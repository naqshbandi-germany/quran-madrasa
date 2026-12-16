import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import Stripe from "stripe";

import { findFamilySubscription } from "@/lib/family-pricing";
import { isSadaqaItem, MAX_SADAQA_PLACES, sadaqaPriceData } from "@/lib/fund";
import { findValidInvitation } from "@/lib/invitations";
import { sendEnrollmentConfirmation } from "@/lib/notification-email";
import { recordEnrollments } from "@/lib/notifications";
import { adoptTrialSamplesSafely } from "@/lib/trial-samples";

import { auth } from "@/auth";
import { getAppUrl } from "@/lib/app-url";
import {
  MAX_PARTICIPANTS_PER_ORDER,
  type CleanParticipant,
  validateParticipant,
  type ParticipantErrors,
  type ParticipantInput,
  type ParticipantRelationValue,
} from "@/lib/participant-rules";
import { accessQuery, canAccessCourse } from "@/lib/course-access";
import { getCourseCapacity } from "@/lib/course-capacity";
import { prisma } from "@/lib/prisma";
import { getStripe } from "@/lib/stripe";
import { removeEnrolledFromWaitlist } from "@/lib/waitlist-cleanup";
import { ensureStripeCustomer } from "@/lib/stripe-customer";

const RELATIONS: ParticipantRelationValue[] = ["SELF", "CHILD", "OTHER"];

function asString(value: unknown) {
  return typeof value === "string" ? value : "";
}

function parseNewParticipant(raw: unknown): ParticipantInput | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Record<string, unknown>;
  const relation = RELATIONS.find((r) => r === value.relation);
  if (!relation) return null;
  return {
    relation,
    name: asString(value.name),
    muslimName: asString(value.muslimName),
    email: asString(value.email),
    birthYear: asString(value.birthYear),
    whatsapp: asString(value.whatsapp),
    whatsappConsent: value.whatsappConsent === true,
    consentConfirmed: value.consentConfirmed === true,
  };
}

// Legt neue Teilnehmer an (falls angegeben) und startet die Stripe-Zahlung fuer den Kurs.
// Der Konto-Inhaber bezahlt ein Abo mit einer Position pro Teilnehmer; die Einschreibung
// erfolgt erst nach erfolgreicher Zahlung ueber den Webhook (lib/subscription-sync.ts).
// Kinderkurse mit Familienpreis: Hat das Konto schon ein Familien-Abo, werden die Plaetze dort
// dazugebucht (gestaffelter Preis, anteilige Rechnung sofort) und die Teilnehmer gleich
// eingeschrieben; sonst entsteht ueber Stripe Checkout ein neues Familien-Abo.
export async function POST(request: Request) {
  const session = await auth();
  if (!session) {
    return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  }

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const courseId = asString(body?.courseId);
  const existingIds = Array.isArray(body?.existingParticipantIds)
    ? [...new Set((body.existingParticipantIds as unknown[]).map(asString).filter(Boolean))]
    : [];
  const rawNew = Array.isArray(body?.newParticipants) ? (body.newParticipants as unknown[]) : [];

  const total = existingIds.length + rawNew.length;
  if (total < 1) {
    return NextResponse.json({ error: "Bitte wähle mindestens einen Teilnehmer aus." }, { status: 400 });
  }
  if (total > MAX_PARTICIPANTS_PER_ORDER) {
    return NextResponse.json(
      { error: `Pro Anmeldung sind höchstens ${MAX_PARTICIPANTS_PER_ORDER} Teilnehmer möglich.` },
      { status: 400 },
    );
  }

  const course = await prisma.course.findUnique({ where: { id: courseId } });

  // Einladung "ohne Zahlung" (von einem Admin): Teilnehmer werden direkt eingetragen.
  const invitationToken = asString(body?.invitationToken);
  const invitation = invitationToken ? await findValidInvitation(invitationToken) : null;
  const freeInvitation =
    invitation && course && invitation.courseId === course.id && invitation.freeEnrollment ? invitation : null;
  // Vergünstigter Platz aus dem Foerdertopf: eigenes Abo zum Eigenanteil (nicht im Familien-Abo).
  const grantInvitation =
    invitation && course && invitation.courseId === course.id && !invitation.freeEnrollment && invitation.fundGrant
      ? { ...invitation, fundGrant: invitation.fundGrant }
      : null;
  if (invitationToken && !freeInvitation && !grantInvitation) {
    return NextResponse.json(
      { error: "Die Einladung ist nicht mehr gültig (abgelaufen oder schon benutzt)." },
      { status: 400 },
    );
  }

  if (!course || !canAccessCourse(course, asString(body?.accessCode)) || (!course.stripePriceId && !freeInvitation)) {
    return NextResponse.json({ error: "Kurs nicht verfügbar." }, { status: 400 });
  }

  // Teilnehmerbegrenzung: voller Kurs -> keine Zahlung, nur Warteliste.
  const capacity = await getCourseCapacity(course.id, course.maxParticipants);
  if (capacity.isFull) {
    return NextResponse.json(
      { error: "Dieser Kurs ist leider ausgebucht. Du kannst dich auf der Kursseite auf die Warteliste setzen." },
      { status: 409 },
    );
  }
  if (capacity.free != null && total > capacity.free) {
    return NextResponse.json(
      {
        error:
          capacity.free === 1
            ? "In diesem Kurs ist nur noch 1 Platz frei. Bitte melde nur 1 Teilnehmer an."
            : `In diesem Kurs sind nur noch ${capacity.free} Plätze frei. Bitte melde höchstens ${capacity.free} Teilnehmer an.`,
      },
      { status: 409 },
    );
  }

  const user = await prisma.user.findUniqueOrThrow({ where: { id: session.user.id } });

  // Bestehende Teilnehmer muessen diesem Konto gehoeren und duerfen noch nicht im Kurs sein.
  const existing = await prisma.participant.findMany({
    where: { id: { in: existingIds }, ownerId: user.id },
    include: { enrollments: { where: { courseId: course.id }, select: { id: true } } },
  });
  if (existing.length !== existingIds.length) {
    return NextResponse.json({ error: "Ein ausgewählter Teilnehmer wurde nicht gefunden." }, { status: 400 });
  }
  const alreadyIn = existing.filter((p) => p.enrollments.length > 0).map((p) => p.name);
  if (alreadyIn.length > 0) {
    return NextResponse.json(
      { error: `Schon in diesem Kurs angemeldet: ${alreadyIn.join(", ")}.` },
      { status: 400 },
    );
  }

  // Familienpreis: Die Anmeldeseite hat den Preis mit der bisherigen Platzzahl im Familien-Abo
  // angezeigt. Hat sich die Zahl inzwischen geaendert, erst neu laden (kein unerwarteter Preis).
  const familySub =
    course.familyPricing && course.stripePriceId && !freeInvitation && !grantInvitation
      ? await findFamilySubscription(user.id, course.stripePriceId)
      : null;
  if (course.familyPricing && !freeInvitation && !grantInvitation && (familySub?.places ?? 0) !== Number(body?.familyPlaces ?? 0)) {
    return NextResponse.json(
      { error: "Dein Familien-Abo hat sich gerade geändert. Bitte lade die Seite neu, damit du den aktuellen Preis siehst." },
      { status: 409 },
    );
  }

  // Sadaqa-Plaetze (anonym verschenkt, monatlich im selben Abo): nur bei normaler Anmeldung.
  const sadaqaPlaces =
    freeInvitation || grantInvitation
      ? 0
      : Math.min(MAX_SADAQA_PLACES, Math.max(0, Math.floor(Number(body?.sadaqaPlaces ?? 0)) || 0));
  const sadaqaData = sadaqaPlaces > 0 ? sadaqaPriceData(course) : null;
  if (sadaqaPlaces > 0 && !sadaqaData) {
    return NextResponse.json({ error: "Sadaqa-Plätze sind gerade nicht verfügbar. Bitte ohne Sadaqa-Platz anmelden." }, { status: 400 });
  }

  // Neue Teilnehmer pruefen. "Ich selbst" nimmt Name und E-Mail immer aus dem Konto.
  const hasSelf = (await prisma.participant.count({ where: { ownerId: user.id, relation: "SELF" } })) > 0;
  const fieldErrors: Record<number, ParticipantErrors> = {};
  const cleaned: CleanParticipant[] = [];
  for (const [index, raw] of rawNew.entries()) {
    const input = parseNewParticipant(raw);
    if (!input) {
      return NextResponse.json({ error: "Ungültige Eingaben." }, { status: 400 });
    }
    if (input.relation === "SELF") {
      if (hasSelf || cleaned.some((c) => c.relation === "SELF")) {
        return NextResponse.json({ error: "Du bist bereits als Teilnehmer angelegt." }, { status: 400 });
      }
      input.name = user.name;
      input.muslimName = user.muslimName ?? "";
      input.email = user.email;
    }
    const { errors, clean } = validateParticipant(input);
    if (!clean) fieldErrors[index] = errors;
    else cleaned.push(clean);
  }
  if (Object.keys(fieldErrors).length > 0) {
    return NextResponse.json(
      { error: "Bitte prüfe die markierten Felder.", fieldErrors },
      { status: 400 },
    );
  }

  const now = new Date();
  const created = await prisma.$transaction(
    cleaned.map((p) =>
      prisma.participant.create({
        data: {
          ownerId: user.id,
          name: p.name,
          muslimName: p.muslimName,
          relation: p.relation,
          birthYear: p.birthYear,
          email: p.email,
          whatsapp: p.whatsapp,
          whatsappConsentAt: p.whatsappConsent ? now : null,
          consentConfirmedAt: p.consentConfirmed ? now : null,
        },
        select: { id: true },
      }),
    ),
  );

  const participantIds = [...existing.map((p) => p.id), ...created.map((p) => p.id)];

  if (freeInvitation) {
    // Einladung genau einmal einloesen (auch bei zwei gleichzeitigen Klicks).
    const claimed = await prisma.invitation.updateMany({
      where: { id: freeInvitation.id, usedAt: null },
      data: { usedAt: new Date() },
    });
    if (claimed.count === 0) {
      return NextResponse.json({ error: "Diese Einladung wurde schon benutzt." }, { status: 400 });
    }
    // Kostenloser Platz aus dem Foerdertopf: Einschreibungen mit dem Platz verknuepfen.
    const fundGrantId = freeInvitation.fundGrant?.id ?? null;
    const enrollments = await prisma.$transaction(
      participantIds.map((participantId) =>
        prisma.enrollment.create({
          data: { userId: user.id, participantId, courseId: course.id, fundGrantId },
          select: { id: true },
        }),
      ),
    );
    if (fundGrantId) {
      await prisma.fundGrant.update({ where: { id: fundGrantId }, data: { redeemedAt: new Date() } });
    }
    // Wer jetzt eingeschrieben ist, steht nicht mehr zusaetzlich auf der Warteliste.
    await removeEnrolledFromWaitlist(course.id);
    revalidatePath("/courses/[slug]", "page");
    revalidatePath("/");
    await adoptTrialSamplesSafely(course.id, participantIds, freeInvitation.id);
    await recordEnrollments(course.id, enrollments.map((e) => e.id));
    try {
      await sendEnrollmentConfirmation(course.id, enrollments.map((e) => e.id));
    } catch (err) {
      console.error("Bestätigungs-Mail nach kostenloser Anmeldung fehlgeschlagen:", err);
    }
    return NextResponse.json({ url: "/dashboard" });
  }

  // Ab hier nur mit Stripe-Preis (oben geprueft, da ohne Einladung Pflicht).
  const stripePriceId = course.stripePriceId!;

  if (familySub) {
    // Sadaqa-Plaetze: vorhandene Sadaqa-Position erhoehen oder neu anlegen.
    const sadaqaItem = familySub.remote.items.data.find(isSadaqaItem);
    const sadaqaUpdate =
      sadaqaPlaces > 0 && sadaqaData
        ? [sadaqaItem ? { id: sadaqaItem.id, quantity: (sadaqaItem.quantity ?? 0) + sadaqaPlaces } : { price_data: sadaqaData, quantity: sadaqaPlaces }]
        : [];
    try {
      // Plaetze dazubuchen: Stripe rechnet die Staffel neu und stellt den Unterschied fuer den
      // Rest des Monats sofort anteilig in Rechnung (mit einer Anmeldegebuehr, falls vorhanden).
      await getStripe().subscriptions.update(familySub.remote.id, {
        items: [{ id: familySub.item.id, quantity: familySub.places + participantIds.length }, ...sadaqaUpdate],
        proration_behavior: "always_invoice",
        // Schlaegt die sofortige Zahlung fehl (Karte abgelehnt, Bestaetigung noetig), lehnt Stripe
        // die Aenderung ab: Das Abo bleibt wie es war, und es wird niemand eingeschrieben.
        payment_behavior: "error_if_incomplete",
        ...(course.signupFeePriceId
          ? { add_invoice_items: [{ price: course.signupFeePriceId, quantity: participantIds.length }] }
          : {}),
      });
    } catch (err) {
      console.error("Familien-Abo konnte nicht erweitert werden:", err);
      if (err instanceof Stripe.errors.StripeCardError || (err instanceof Stripe.errors.StripeError && err.statusCode === 402)) {
        return NextResponse.json(
          {
            error:
              "Die Zahlung für die zusätzlichen Plätze hat nicht geklappt. Bitte prüfe deine Zahlungsart unter „Abo verwalten“ und versuche es dann noch einmal. Es wurde niemand eingeschrieben.",
          },
          { status: 402 },
        );
      }
      const message = err instanceof Stripe.errors.StripeError ? err.message : "Unbekannter Fehler.";
      return NextResponse.json({ error: `Stripe-Fehler: ${message}` }, { status: 500 });
    }
    const enrollments = await prisma.$transaction(
      participantIds.map((participantId) =>
        prisma.enrollment.create({
          data: { userId: user.id, participantId, courseId: course.id, subscriptionId: familySub.local.id },
          select: { id: true, participant: { select: { name: true, muslimName: true } } },
        }),
      ),
    );
    await prisma.subscription.update({
      where: { id: familySub.local.id },
      data: { quantity: familySub.places + participantIds.length },
    });
    revalidatePath("/courses/[slug]", "page");
    revalidatePath("/");
    await adoptTrialSamplesSafely(course.id, participantIds);
    await recordEnrollments(course.id, enrollments.map((e) => e.id));
    try {
      await sendEnrollmentConfirmation(course.id, enrollments.map((e) => e.id));
    } catch (err) {
      console.error("Bestätigungs-Mail nach Erweiterung des Familien-Abos fehlgeschlagen:", err);
    }
    return NextResponse.json({ url: "/dashboard?checkout=success" });
  }

  try {
    const stripe = getStripe();
    const stripeCustomerId = await ensureStripeCustomer(user);

    const appUrl = getAppUrl();
    const query = accessQuery(course);
    const cancelUrl = `${appUrl}/courses/${course.slug}/anmelden${query ? `${query}&` : "?"}checkout=cancelled`;
    const metadata = {
      userId: user.id,
      courseId: course.id,
      // Hoechstens 10 IDs (je 25 Zeichen) und damit unter dem Stripe-Limit von 500 Zeichen.
      participantIds: participantIds.join(","),
      // Familien-Abo: spaeter koennen Plaetze in weiteren Familienpreis-Kursen dazukommen.
      ...(course.familyPricing && !grantInvitation ? { family: "1" } : {}),
      // Vergünstigter Platz aus dem Foerdertopf (siehe subscription-sync.ts)
      ...(grantInvitation ? { fundGrantId: grantInvitation.fundGrant.id } : {}),
    };

    // Eingebetteter Checkout: Stripe zeigt das Zahlungsformular auf unserer Anmeldeseite
    // (siehe enroll-wizard.tsx). Nach der Zahlung leitet Stripe auf return_url weiter.
    // Ohne NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY (z. B. in Preview) wie bisher zur Stripe-Seite.
    const embedded = Boolean(process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY);
    // Vergünstigter Platz: Kursprodukt zum Eigenanteil, ohne Anmeldegebuehr.
    const coursePosition = grantInvitation
      ? {
          price_data: {
            currency: course.currency,
            product: await coursePriceProduct(stripe, stripePriceId),
            unit_amount: grantInvitation.fundGrant.ownShareCents,
            recurring: { interval: "month" as const },
          },
          quantity: participantIds.length,
        }
      : { price: stripePriceId, quantity: participantIds.length };
    const lineItems = [
      coursePosition,
      // Optional: einmalige Anmeldegebuehr pro Teilnehmer, faellig mit der ersten Rechnung.
      ...(course.signupFeePriceId && !grantInvitation ? [{ price: course.signupFeePriceId, quantity: participantIds.length }] : []),
      // Sadaqa-Plaetze als zweite Position im selben Abo
      ...(sadaqaData ? [{ price_data: sadaqaData, quantity: sadaqaPlaces }] : []),
    ];
    const successUrl = `${appUrl}/dashboard?checkout=success`;

    if (!embedded) {
      const checkoutSession = await stripe.checkout.sessions.create({
        mode: "subscription",
        customer: stripeCustomerId,
        line_items: lineItems,
        success_url: successUrl,
        cancel_url: cancelUrl,
        metadata,
        subscription_data: { metadata },
      });
      return NextResponse.json({ url: checkoutSession.url });
    }

    const checkoutSession = await stripe.checkout.sessions.create({
      mode: "subscription",
      ui_mode: "embedded_page",
      customer: stripeCustomerId,
      line_items: lineItems,
      return_url: successUrl,
      metadata,
      subscription_data: { metadata },
    });

    // cancelUrl: "Zurück" im Wizard laedt die Anmeldeseite neu (die eben angelegten Teilnehmer
    // sind dann gespeichert und werden nicht doppelt angelegt).
    return NextResponse.json({ clientSecret: checkoutSession.client_secret, sessionId: checkoutSession.id, cancelUrl });
  } catch (err) {
    console.error("Stripe checkout error:", err);
    const message = err instanceof Stripe.errors.StripeError ? err.message : "Unbekannter Fehler.";
    return NextResponse.json({ error: `Stripe-Fehler: ${message}` }, { status: 500 });
  }
}

// Produkt des Kurspreises (fuer einen vergünstigten Preis zum selben Produkt).
async function coursePriceProduct(stripe: Stripe, priceId: string) {
  const price = await stripe.prices.retrieve(priceId);
  return typeof price.product === "string" ? price.product : price.product.id;
}
