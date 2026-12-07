import { NextResponse } from "next/server";

import { findEmailSettings, setPreferences } from "@/lib/email-optout";
import { isOptOutCategory } from "@/lib/email-optout-types";

// Abmelden mit einem Klick aus dem Mailprogramm (Header List-Unsubscribe-Post, RFC 8058): Das
// Mailprogramm schickt einen POST an die Adresse aus dem Header List-Unsubscribe.
export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const category = new URL(request.url).searchParams.get("k") ?? "";
  const row = await findEmailSettings(token);
  if (!row || !isOptOutCategory(category)) {
    return NextResponse.json({ error: "Ungültiger Link." }, { status: 400 });
  }
  await setPreferences(row, { [category]: false });
  return NextResponse.json({ ok: true });
}

// Ein normaler Aufruf (z. B. Link im Browser geoeffnet) fuehrt zur Seite mit dem Knopf.
export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const url = new URL(request.url);
  const category = url.searchParams.get("k");
  const target = new URL(`/email-einstellungen/${token}`, url);
  if (category) target.searchParams.set("abmelden", category);
  return NextResponse.redirect(target);
}
