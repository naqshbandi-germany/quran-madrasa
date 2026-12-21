"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import { getAppUrl } from "@/lib/app-url";
import { getStripe } from "@/lib/stripe";
import { findMembershipByToken, resendManageLinks } from "@/lib/support-membership";

export type ResendState = { ok: boolean; message: string } | null;

// "Link verloren?": schickt fuer jede laufende Foerdermitgliedschaft dieser Adresse einen neuen
// Verwalten-Link. Die Antwort verraet nicht, ob es eine gibt.
export async function requestManageLink(_prev: ResendState, formData: FormData): Promise<ResendState> {
  const parsed = z.string().trim().email().max(200).safeParse(formData.get("email"));
  if (!parsed.success) return { ok: false, message: "Bitte gib eine gültige E-Mail-Adresse an." };
  try {
    await resendManageLinks(parsed.data);
  } catch (err) {
    console.error("Verwalten-Link konnte nicht verschickt werden:", err);
    return { ok: false, message: "Das hat gerade nicht geklappt. Bitte versuche es später noch einmal." };
  }
  return {
    ok: true,
    message: "Falls unter dieser Adresse eine Fördermitgliedschaft läuft, ist ein neuer Link unterwegs. Bitte schau in dein Postfach.",
  };
}

// Persoenlicher Link: weiter ins Stripe-Kundenportal (Betrag ansehen, Zahlungsart aendern, kuendigen).
export async function openSupportPortal(formData: FormData) {
  const token = String(formData.get("token") ?? "");
  const membership = await findMembershipByToken(token);
  if (!membership) redirect("/foerdern?link=ungueltig");
  const session = await getStripe().billingPortal.sessions.create({
    customer: membership.stripeCustomerId,
    return_url: `${getAppUrl()}/foerdern/verwalten/${token}`,
  });
  redirect(session.url);
}
