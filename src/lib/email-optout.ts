import { createHmac, timingSafeEqual } from "node:crypto";

import type { EmailSettings } from "@prisma/client";

import { getAppUrl } from "@/lib/app-url";
import {
  PARTICIPANT_GROUPS,
  TEACHER_GROUPS,
  isOptOutKey,
  notificationGroup,
  type OptOutCategory,
  type OptOutGroup,
  type OptOutKey,
} from "@/lib/email-optout-types";
import type { UnsubscribeLinks } from "@/lib/email-render";
import { NOTIFICATION_TYPE_INFO, typesForRole, type NotificationTypeKey } from "@/lib/notification-types";
import { prisma } from "@/lib/prisma";

// E-Mail-Einstellungen pro Adresse (Tabelle EmailSettings) und der persoenliche Link dazu.
// Der Link funktioniert ohne Login: "<ID>-<Signatur>", laesst sich jederzeit neu erzeugen und
// laeuft nicht ab (Abmelde-Links muessen auch in alten Mails funktionieren).

export function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

function secret() {
  const value = process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET;
  if (!value) throw new Error("AUTH_SECRET ist nicht gesetzt.");
  return value;
}

function signature(id: string) {
  return createHmac("sha256", secret()).update(`email-einstellungen:${id}`).digest("base64url").slice(0, 32);
}

function tokenFor(id: string) {
  return `${id}-${signature(id)}`;
}

function parseToken(token: string) {
  if (token.length > 100) return null;
  const cut = token.indexOf("-");
  const id = token.slice(0, cut);
  const sig = token.slice(cut + 1);
  if (cut < 1 || !sig || id.length > 40 || !/^[a-z0-9]+$/.test(id)) return null;
  const expected = Buffer.from(signature(id));
  const given = Buffer.from(sig);
  return expected.length === given.length && timingSafeEqual(expected, given) ? id : null;
}

export function emailSettingsPath(token: string, category?: OptOutCategory) {
  return `/email-einstellungen/${token}${category ? `?abmelden=${encodeURIComponent(category)}` : ""}`;
}

// Zeile fuer eine Adresse, wird beim ersten Mal angelegt.
async function settingsRow(email: string) {
  const normalized = normalizeEmail(email);
  return prisma.emailSettings.upsert({ where: { email: normalized }, create: { email: normalized }, update: {} });
}

export async function emailSettingsToken(email: string) {
  return tokenFor((await settingsRow(email)).id);
}

export async function findEmailSettings(token: string | null | undefined) {
  const id = token ? parseToken(token) : null;
  return id ? prisma.emailSettings.findUnique({ where: { id } }) : null;
}

// Links fuer den Fusstext und die Header List-Unsubscribe einer abbestellbaren Mail.
function linksFor(id: string, category: OptOutCategory): UnsubscribeLinks {
  const appUrl = getAppUrl();
  const token = tokenFor(id);
  const oneClick = `${appUrl}/api/email-abmelden/${token}?k=${encodeURIComponent(category)}`;
  return {
    unsubscribeUrl: `${appUrl}${emailSettingsPath(token, category)}`,
    settingsUrl: `${appUrl}${emailSettingsPath(token)}`,
    headers: {
      "List-Unsubscribe": `<${oneClick}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
  };
}

// Vor dem Versand einer abbestellbaren Mail: null, wenn die Adresse sie abbestellt hat, sonst
// die Links fuer Fusstext und Header. Kann die Datenbank nicht gelesen werden, geht die Mail
// ohne Links raus (lieber eine Erinnerung zu viel als keine).
export async function unsubscribeLinks(email: string, category: OptOutCategory): Promise<UnsubscribeLinks | null | undefined> {
  try {
    const row = await settingsRow(email);
    if (isOptOutKey(category) && row.optOuts.includes(category)) return null;
    return linksFor(row.id, category);
  } catch (err) {
    console.error(`E-Mail-Einstellungen fuer ${email} konnten nicht gelesen werden:`, err);
    return undefined;
  }
}

// Welche der Adressen eine Mailart abbestellt haben (klein geschrieben), z. B. um fuer sie gar
// nicht erst eine Feedback-Zeile anzulegen.
export async function optedOutEmails(emails: string[], key: OptOutKey): Promise<Set<string>> {
  if (emails.length === 0) return new Set();
  const rows = await prisma.emailSettings.findMany({
    where: { email: { in: emails.map(normalizeEmail) }, optOuts: { has: key } },
    select: { email: true },
  });
  return new Set(rows.map((r) => r.email));
}

// Konto mit dieser Adresse, wenn es Lehrkraft oder Admin ist (fuer die Benachrichtigungen).
async function staffAccount(email: string) {
  return prisma.user.findFirst({
    where: { email: { equals: email, mode: "insensitive" }, role: { in: ["TEACHER", "ADMIN"] } },
    select: { id: true, role: true },
  });
}

async function hasEnrollments(email: string) {
  const match = { equals: email, mode: "insensitive" } as const;
  const count = await prisma.enrollment.count({
    where: { OR: [{ participant: { email: match } }, { user: { email: match } }] },
  });
  return count > 0;
}

async function notificationEmails(userId: string, types: NotificationTypeKey[]) {
  const prefs = await prisma.notificationPreference.findMany({ where: { userId, type: { in: types } } });
  return Object.fromEntries(
    types.map((type) => [type, prefs.find((p) => p.type === type)?.email ?? NOTIFICATION_TYPE_INFO[type].emailByDefault]),
  ) as Record<NotificationTypeKey, boolean>;
}

export type EmailPreferenceView = {
  groups: OptOutGroup[];
  // Kategorie -> Mail erwuenscht
  wanted: Record<string, boolean>;
};

// Was die Einstellungsseite fuer eine Adresse zeigt. scope: "all" (oeffentliche Seite: alles,
// was diese Adresse bekommen kann), "participant" (Mein Konto) oder "teacher" (Lehrer-Bereich,
// ohne die Benachrichtigungen, die dort ein eigenes Formular haben).
export async function preferenceView(
  row: EmailSettings,
  scope: "all" | "participant" | "teacher" = "all",
): Promise<EmailPreferenceView> {
  const groups: OptOutGroup[] = [];
  const wanted: Record<string, boolean> = {};
  const staff = scope === "all" ? await staffAccount(row.email) : null;
  // Lehrkraefte und Admins sehen die Mails fuer Teilnehmer nur, wenn sie selbst (oder ihre
  // Teilnehmer) in einem Kurs eingeschrieben sind.
  if (scope === "participant" || (scope === "all" && (!staff || (await hasEnrollments(row.email))))) {
    groups.push(...PARTICIPANT_GROUPS);
  }
  if (scope === "teacher") groups.push(...TEACHER_GROUPS);
  if (scope === "all") {
    if (staff) {
      const types = typesForRole(staff.role);
      groups.push(...TEACHER_GROUPS, notificationGroup(types));
      const emails = await notificationEmails(staff.id, types);
      for (const type of types) wanted[`notify:${type}`] = emails[type];
    }
  }
  for (const group of groups) {
    for (const item of group.items) {
      if (isOptOutKey(item.category)) wanted[item.category] = !row.optOuts.includes(item.category);
    }
  }
  return { groups, wanted };
}

// Zeile und Link fuer die Adresse eines angemeldeten Kontos (Mein Konto, Lehrer-Bereich).
export async function ownEmailSettings(email: string, scope: "participant" | "teacher") {
  const row = await settingsRow(email);
  return { token: tokenFor(row.id), ...(await preferenceView(row, scope)) };
}

// Mail an- oder abbestellen. Ereignistypen der Benachrichtigungen landen in NotificationPreference
// des Kontos mit dieser Adresse (nur Lehrkraefte und Admins).
export async function setPreferences(row: EmailSettings, changes: Partial<Record<OptOutCategory, boolean>>) {
  const entries = Object.entries(changes) as [OptOutCategory, boolean][];
  const optOuts = new Set(row.optOuts);
  for (const [category, wanted] of entries) {
    if (!isOptOutKey(category)) continue;
    if (wanted) optOuts.delete(category);
    else optOuts.add(category);
  }
  await prisma.emailSettings.update({ where: { id: row.id }, data: { optOuts: [...optOuts] } });

  const notify = entries.filter(([category]) => category.startsWith("notify:"));
  if (notify.length === 0) return;
  const staff = await staffAccount(row.email);
  if (!staff) return;
  const allowed = new Set<string>(typesForRole(staff.role));
  await prisma.$transaction(
    notify
      .map(([category, email]) => [category.slice(7) as NotificationTypeKey, email] as const)
      .filter(([type]) => allowed.has(type))
      .map(([type, email]) =>
        prisma.notificationPreference.upsert({
          where: { userId_type: { userId: staff.id, type } },
          create: { userId: staff.id, type, email },
          update: { email },
        }),
      ),
  );
}

// Nach dem Wechsel der E-Mail-Adresse eines Kontos: Einstellungen mitnehmen, sofern fuer die
// neue Adresse noch keine gespeichert sind.
export async function moveEmailSettings(oldEmail: string, newEmail: string) {
  const from = normalizeEmail(oldEmail);
  const to = normalizeEmail(newEmail);
  if (from === to) return;
  try {
    const existing = await prisma.emailSettings.findUnique({ where: { email: to } });
    if (existing) return;
    await prisma.emailSettings.updateMany({ where: { email: from }, data: { email: to } });
  } catch (err) {
    console.error("E-Mail-Einstellungen konnten nicht auf die neue Adresse übertragen werden:", err);
  }
}
