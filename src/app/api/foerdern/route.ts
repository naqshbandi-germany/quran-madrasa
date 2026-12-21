import { NextResponse } from "next/server";
import Stripe from "stripe";
import { z } from "zod";

import { getAppUrl } from "@/lib/app-url";
import { SUPPORT_MAX_CENTS, SUPPORT_MIN_CENTS, supportProductId } from "@/lib/fund";
import { getStripe } from "@/lib/stripe";

const schema = z.object({
  amountCents: z.number().int().min(SUPPORT_MIN_CENTS).max(SUPPORT_MAX_CENTS),
  name: z.string().trim().min(2, "Bitte gib deinen Namen an.").max(100),
  email: z.string().trim().email("Bitte gib eine gültige E-Mail-Adresse an.").max(200),
});

// Startet eine Foerdermitgliedschaft (monatliches Stripe-Abo ohne Konto). Den Abschluss gleicht der
// Webhook ab (subscription-sync.ts -> support-membership.ts) und verschickt den Verwalten-Link.
export async function POST(request: Request) {
  const product = supportProductId();
  if (!product) {
    return NextResponse.json({ error: "Die Fördermitgliedschaft ist gerade nicht verfügbar." }, { status: 503 });
  }

  const body = await request.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const message =
      issue?.path[0] === "amountCents"
        ? `Bitte wähle einen Betrag zwischen ${SUPPORT_MIN_CENTS / 100} € und ${SUPPORT_MAX_CENTS / 100} € im Monat.`
        : (issue?.message ?? "Ungültige Eingaben.");
    return NextResponse.json({ error: message }, { status: 400 });
  }
  const { amountCents, name, email } = parsed.data;

  const appUrl = getAppUrl();
  try {
    const session = await getStripe().checkout.sessions.create({
      mode: "subscription",
      customer_email: email,
      line_items: [
        {
          price_data: { currency: "eur", product, unit_amount: amountCents, recurring: { interval: "month" } },
          quantity: 1,
        },
      ],
      metadata: { kind: "support" },
      subscription_data: { metadata: { kind: "support", name } },
      success_url: `${appUrl}/foerdern/danke`,
      cancel_url: `${appUrl}/foerdern?abgebrochen=1`,
    });
    return NextResponse.json({ url: session.url });
  } catch (err) {
    console.error("Fördermitgliedschaft: Checkout fehlgeschlagen:", err);
    const message = err instanceof Stripe.errors.StripeError ? err.message : "Unbekannter Fehler.";
    return NextResponse.json({ error: `Stripe-Fehler: ${message}` }, { status: 500 });
  }
}
