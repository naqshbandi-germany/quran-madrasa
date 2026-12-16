import type Stripe from "stripe";

import { prisma } from "@/lib/prisma";
import { getStripe } from "@/lib/stripe";

// Foerdermodell: Sadaqa-Plaetze (zweite Position im Kurs- oder Familien-Abo) und Foerderbeitraege
// (eigene Abos ohne Konto) fliessen in einen gemeinsamen Foerdertopf. Daraus vergeben Lehrkraft
// oder Admin kostenlose oder vergünstigte Plaetze ueber eine Einladung (FundGrant).
//
// In Stripe gibt es dafuer je ein Produkt ohne festen Preis; der Betrag kommt per price_data aus
// dem Code. Die Produkt-IDs stehen in Umgebungsvariablen (oeffentlich, nicht geheim):
//   STRIPE_SADAQA_PRODUCT_ID   Produkt "Islam unter Freunden – Sadaqa-Platz"
//   STRIPE_SUPPORT_PRODUCT_ID  Produkt "Islam unter Freunden – Fördermitgliedschaft"

export const MAX_SADAQA_PLACES = 3;

// Feste Stufen der Foerdermitgliedschaft und Grenzen fuer den frei gewaehlten Betrag (Cent/Monat).
export const SUPPORT_TIERS_CENTS = [500, 1000, 2500, 5000] as const;
export const SUPPORT_MIN_CENTS = 500;
export const SUPPORT_MAX_CENTS = 100_000;

export function sadaqaProductId() {
  return process.env.STRIPE_SADAQA_PRODUCT_ID?.trim() || null;
}

export function supportProductId() {
  return process.env.STRIPE_SUPPORT_PRODUCT_ID?.trim() || null;
}

// Wert eines Kursplatzes pro Monat: Preis fuer einen Teilnehmer (bei Familienpreis-Kursen die
// erste Staffelstufe, die als Kurspreis eingetragen ist). Danach richten sich der Sadaqa-Platz
// und der Wert eines vergebenen Platzes.
export function placeValueCents(course: { priceCents: number }) {
  return Math.max(0, course.priceCents);
}

function productOf(price: string | Stripe.Price | Stripe.DeletedPrice | null | undefined) {
  if (!price || typeof price === "string" || price.deleted) return null;
  return typeof price.product === "string" ? price.product : (price.product?.id ?? null);
}

export function isSadaqaItem(item: Stripe.SubscriptionItem) {
  const sadaqa = sadaqaProductId();
  return Boolean(sadaqa) && productOf(item.price) === sadaqa;
}

// Kursposition eines Abos (nicht die Sadaqa-Position).
export function courseItem(subscription: Stripe.Subscription) {
  return subscription.items.data.find((item) => !isSadaqaItem(item)) ?? subscription.items.data[0];
}

// Sadaqa-Plaetze eines Abos: Anzahl und monatlicher Betrag.
export function sadaqaOf(subscription: Stripe.Subscription) {
  let places = 0;
  let monthlyCents = 0;
  for (const item of subscription.items.data) {
    if (!isSadaqaItem(item)) continue;
    const quantity = item.quantity ?? 0;
    places += quantity;
    monthlyCents += quantity * (item.price.unit_amount ?? 0);
  }
  return { places, monthlyCents };
}

// Position fuer neue Sadaqa-Plaetze (Checkout oder Abo-Aenderung).
export function sadaqaPriceData(course: { priceCents: number; currency: string }) {
  const product = sadaqaProductId();
  if (!product || placeValueCents(course) <= 0) return null;
  return {
    currency: course.currency,
    product,
    unit_amount: placeValueCents(course),
    recurring: { interval: "month" as const },
  };
}

// Webhook invoice.paid: Sadaqa- und Foerderanteil der Rechnung in den Topf buchen (idempotent).
export async function recordInvoiceIncome(invoice: Stripe.Invoice) {
  const sadaqa = sadaqaProductId();
  const support = supportProductId();
  if (!invoice.id || (!sadaqa && !support)) return;

  let lines = invoice.lines?.data ?? [];
  if (invoice.lines?.has_more) {
    lines = [];
    for await (const line of getStripe().invoices.listLineItems(invoice.id, { limit: 100 })) lines.push(line);
  }

  const sums = { SADAQA: 0, SUPPORT: 0 };
  for (const line of lines) {
    const product = line.pricing?.price_details?.product;
    if (sadaqa && product === sadaqa) sums.SADAQA += line.amount;
    else if (support && product === support) sums.SUPPORT += line.amount;
  }

  const subscription = invoice.parent?.subscription_details?.subscription;
  const subscriptionId = typeof subscription === "string" ? subscription : (subscription?.id ?? null);
  const paidAt = new Date((invoice.status_transitions?.paid_at ?? invoice.created) * 1000);
  for (const source of ["SADAQA", "SUPPORT"] as const) {
    if (sums[source] === 0) continue;
    await prisma.fundIncome.upsert({
      where: { stripeInvoiceId_source: { stripeInvoiceId: invoice.id, source } },
      create: { source, amountCents: sums[source], stripeInvoiceId: invoice.id, stripeSubscriptionId: subscriptionId, paidAt },
      update: { amountCents: sums[source] },
    });
  }
}

const OPEN = { in: ["ACTIVE", "PAST_DUE"] as ("ACTIVE" | "PAST_DUE")[] };

// Vergebene Plaetze, bei denen niemand mehr eingeschrieben ist, als beendet markieren (z. B. nach
// Austragen oder Kuendigung). Das Enddatum ist der Zeitpunkt, an dem das auffaellt.
async function closeEndedGrants() {
  await prisma.fundGrant.updateMany({
    where: { redeemedAt: { not: null }, endedAt: null, enrollments: { none: {} } },
    data: { endedAt: new Date() },
  });
}

// Angefangene Monate zwischen zwei Zeitpunkten (mindestens 1).
function startedMonths(from: Date, to: Date) {
  const months = (to.getFullYear() - from.getFullYear()) * 12 + (to.getMonth() - from.getMonth());
  return Math.max(1, months + (to.getDate() >= from.getDate() ? 1 : 0));
}

// Stand des Foerdertopfs: laufende Zusagen und vergebene Plaetze pro Monat, Eingaenge und
// (geschaetzter) Verbrauch seit Start.
export async function fundOverview() {
  await closeEndedGrants();
  const now = new Date();

  const [sadaqa, support, income, grants] = await Promise.all([
    prisma.subscription.aggregate({
      where: { status: OPEN, sadaqaPlaces: { gt: 0 } },
      _sum: { sadaqaPlaces: true, sadaqaMonthlyCents: true },
      _count: true,
    }),
    prisma.supportMembership.aggregate({
      where: { status: OPEN },
      _sum: { amountCents: true },
      _count: true,
    }),
    prisma.fundIncome.groupBy({ by: ["source"], _sum: { amountCents: true } }),
    prisma.fundGrant.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        course: { select: { id: true, title: true, teacherId: true } },
        grantedBy: { select: { name: true, muslimName: true } },
        invitation: { select: { name: true, email: true, expiresAt: true, usedAt: true } },
        enrollments: { select: { participant: { select: { name: true, muslimName: true } } } },
      },
    }),
  ]);

  const grantRows = grants.map((grant) => {
    const places = grant.enrollments.length;
    const status: "offen" | "abgelaufen" | "aktiv" | "beendet" = grant.endedAt
      ? "beendet"
      : grant.redeemedAt
        ? "aktiv"
        : grant.invitation && grant.invitation.expiresAt > now
          ? "offen"
          : "abgelaufen";
    // Verbrauch seit Einloesung: Wert pro Platz und angefangenem Monat (Plaetze zum heutigen Stand
    // bzw. mindestens einer, wenn schon beendet).
    const spentCents = grant.redeemedAt
      ? grant.valueCents * Math.max(1, places) * startedMonths(grant.redeemedAt, grant.endedAt ?? now)
      : 0;
    return { ...grant, places, status, monthlyCents: status === "aktiv" ? grant.valueCents * places : 0, spentCents };
  });

  const incomeBy = Object.fromEntries(income.map((row) => [row.source, row._sum.amountCents ?? 0])) as Partial<
    Record<"SADAQA" | "SUPPORT", number>
  >;
  const pledgedMonthlyCents = (sadaqa._sum.sadaqaMonthlyCents ?? 0) + (support._sum.amountCents ?? 0);
  const grantedMonthlyCents = grantRows.reduce((sum, g) => sum + g.monthlyCents, 0);
  // Offene Einladungen sind zugesagt, aber noch nicht eingeloest (Wert je eingeladenem Platz).
  const reservedMonthlyCents = grantRows.filter((g) => g.status === "offen").reduce((sum, g) => sum + g.valueCents, 0);
  const incomeCents = (incomeBy.SADAQA ?? 0) + (incomeBy.SUPPORT ?? 0);
  const spentCents = grantRows.reduce((sum, g) => sum + g.spentCents, 0);

  return {
    sadaqa: {
      places: sadaqa._sum.sadaqaPlaces ?? 0,
      monthlyCents: sadaqa._sum.sadaqaMonthlyCents ?? 0,
      subscriptions: sadaqa._count,
    },
    support: { members: support._count, monthlyCents: support._sum.amountCents ?? 0 },
    pledgedMonthlyCents,
    grantedMonthlyCents,
    reservedMonthlyCents,
    availableMonthlyCents: pledgedMonthlyCents - grantedMonthlyCents - reservedMonthlyCents,
    income: { sadaqaCents: incomeBy.SADAQA ?? 0, supportCents: incomeBy.SUPPORT ?? 0, totalCents: incomeCents },
    spentCents,
    balanceCents: incomeCents - spentCents,
    grants: grantRows,
  };
}

// Kurzfassung fuer Lehrkraefte (ohne Namen): was im Topf pro Monat noch frei ist.
export async function fundAvailableMonthlyCents() {
  const overview = await fundOverview();
  return overview.availableMonthlyCents;
}
