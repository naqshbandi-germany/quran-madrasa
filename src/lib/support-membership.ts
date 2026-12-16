import { randomBytes } from "node:crypto";

import { Prisma, SubscriptionStatus } from "@prisma/client";
import type Stripe from "stripe";

import { getAppUrl } from "@/lib/app-url";
import { formatPrice } from "@/lib/course-labels";
import { buildEmail } from "@/lib/email-templates";
import { hashResetToken } from "@/lib/password-reset";
import { prisma } from "@/lib/prisma";
import { deliverEmail, EMAIL_FROM } from "@/lib/resend";
import { getStripe } from "@/lib/stripe";

// Foerdermitgliedschaft "Islam unter Freunden": monatliches Stripe-Abo ohne Konto (Metadaten
// kind=support). Verwaltet wird sie ueber einen persoenlichen Link, der per Mail kommt; nur der
// Hash des Tokens wird gespeichert. Auf /foerdern laesst sich der Link neu anfordern.

function mapStatus(status: Stripe.Subscription.Status): SubscriptionStatus {
  switch (status) {
    case "active":
    case "trialing":
      return SubscriptionStatus.ACTIVE;
    case "past_due":
    case "unpaid":
      return SubscriptionStatus.PAST_DUE;
    case "canceled":
      return SubscriptionStatus.CANCELED;
    default:
      return SubscriptionStatus.INCOMPLETE;
  }
}

function newToken() {
  const token = randomBytes(24).toString("base64url");
  return { token, hash: hashResetToken(token) };
}

export function manageUrl(token: string) {
  return `${getAppUrl()}/foerdern/verwalten/${token}`;
}

async function sendWelcome(membership: { email: string; name: string | null; amountCents: number }, token: string) {
  const { subject, html } = await buildEmail("support_welcome", {
    name: membership.name?.trim() || "liebe Unterstützerin, lieber Unterstützer",
    betrag: formatPrice(membership.amountCents, "eur"),
    link: manageUrl(token),
  });
  try {
    await deliverEmail({ from: EMAIL_FROM, to: membership.email, subject, html });
  } catch (err) {
    console.error("Mail zur Fördermitgliedschaft fehlgeschlagen:", err);
  }
}

// Gleicht ein Stripe-Abo der Foerdermitgliedschaft mit der Datenbank ab (idempotent). Beim ersten
// Mal geht die Dankes-Mail mit dem Verwalten-Link raus.
export async function syncSupportMembership(subscription: Stripe.Subscription) {
  const item = subscription.items.data[0];
  const customerId = typeof subscription.customer === "string" ? subscription.customer : subscription.customer.id;
  const data = {
    stripeCustomerId: customerId,
    amountCents: (item?.price.unit_amount ?? 0) * (item?.quantity ?? 1),
    status: mapStatus(subscription.status),
    cancelAtPeriodEnd: subscription.cancel_at_period_end,
    currentPeriodEnd: item?.current_period_end ? new Date(item.current_period_end * 1000) : null,
  };

  const existing = await prisma.supportMembership.findUnique({ where: { stripeSubscriptionId: subscription.id } });
  if (existing) {
    await prisma.supportMembership.update({ where: { id: existing.id }, data });
    return;
  }

  // Erst mit bezahltem Abo anlegen (bei "incomplete" kommt spaeter ein weiteres Ereignis).
  if (data.status !== "ACTIVE") return;

  const customer = await getStripe().customers.retrieve(customerId);
  const email = !customer.deleted ? customer.email : null;
  if (!email) {
    console.error(`Fördermitgliedschaft ${subscription.id}: Stripe-Kunde ohne E-Mail-Adresse.`);
    return;
  }
  const name = subscription.metadata.name?.trim() || (!customer.deleted && customer.name) || null;
  const { token, hash } = newToken();
  try {
    await prisma.supportMembership.create({
      data: { ...data, stripeSubscriptionId: subscription.id, email: email.toLowerCase(), name, manageTokenHash: hash },
    });
  } catch (err) {
    // Gleichzeitiges zweites Ereignis hat den Datensatz schon angelegt (und die Mail verschickt).
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      await prisma.supportMembership.update({ where: { stripeSubscriptionId: subscription.id }, data });
      return;
    }
    throw err;
  }
  await sendWelcome({ email, name, amountCents: data.amountCents }, token);
  await prisma.supportMembership.update({
    where: { stripeSubscriptionId: subscription.id },
    data: { welcomeSentAt: new Date() },
  });
}

export async function findMembershipByToken(token: string) {
  if (!token || token.length > 100) return null;
  return prisma.supportMembership.findUnique({ where: { manageTokenHash: hashResetToken(token) } });
}

// Link neu anfordern: Fuer jede laufende Foerdermitgliedschaft mit dieser Adresse einen neuen
// Link erzeugen (der alte wird ungueltig) und per Mail schicken. Gibt nichts preis, ob es eine gibt.
export async function resendManageLinks(email: string) {
  const memberships = await prisma.supportMembership.findMany({
    where: { email: email.trim().toLowerCase(), status: { not: "CANCELED" } },
  });
  for (const membership of memberships) {
    const { token, hash } = newToken();
    await prisma.supportMembership.update({ where: { id: membership.id }, data: { manageTokenHash: hash } });
    await sendWelcome(membership, token);
  }
}
