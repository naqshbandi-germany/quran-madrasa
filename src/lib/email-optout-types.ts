// Abbestellbare Mails und ihre Gruppen fuer die E-Mail-Einstellungen. Wird auch in
// Client-Komponenten verwendet und darf deshalb nichts Serverseitiges importieren.
//
// Abbestellbar sind nur Mails, die regelmaessig automatisch kommen und ohne die niemand etwas
// verpasst, das er nicht auch anders erfaehrt (Erinnerungen, Bitte um Feedback,
// Benachrichtigungen an Lehrkraefte). Konto-, Zahlungs- und Vorgangsmails (Passwort,
// Einladungen, Anmeldung, Zahlung fehlgeschlagen) sowie Aenderungen am Kurs (Stunde verschoben
// oder abgesagt) und Nachrichten der Lehrkraft kommen immer.

import { EMAIL_TEMPLATES, type EmailTemplateKey } from "@/lib/email-defaults";
import { NOTIFICATION_TYPE_INFO, isNotificationType, type NotificationTypeKey } from "@/lib/notification-types";

// Mailarten, die pro E-Mail-Adresse abbestellt werden koennen (gespeichert in EmailSettings.optOuts).
export const OPT_OUT_KEYS = [
  "reminder_24h",
  "reminder_1h",
  "reminder_start",
  "session_feedback",
  "teacher_reminder_1h",
] as const satisfies readonly EmailTemplateKey[];

export type OptOutKey = (typeof OPT_OUT_KEYS)[number];

// Was ein Abmelde-Link abbestellt: eine Mailart oder ein Ereignistyp der Benachrichtigungen an
// Lehrkraefte und Admins (gespeichert in NotificationPreference des Kontos mit dieser Adresse).
export type OptOutCategory = OptOutKey | `notify:${NotificationTypeKey}`;

export function isOptOutKey(value: string): value is OptOutKey {
  return (OPT_OUT_KEYS as readonly string[]).includes(value);
}

export function isOptOutCategory(value: string): value is OptOutCategory {
  return isOptOutKey(value) || (value.startsWith("notify:") && isNotificationType(value.slice(7)));
}

export function notificationCategory(type: NotificationTypeKey): OptOutCategory {
  return `notify:${type}`;
}

export type OptOutItem = { category: OptOutCategory; label: string; description?: string };
export type OptOutGroup = { id: string; label: string; description: string; items: OptOutItem[] };

const REMINDERS: OptOutGroup = {
  id: "erinnerungen",
  label: "Erinnerungen an die Stunde",
  description: "Vor jeder Kursstunde, mit dem Link zum Unterricht.",
  items: [
    { category: "reminder_24h", label: "Einen Tag vorher", description: "Mit der Bitte um eine Hörprobe, wenn die Lehrkraft eine wünscht." },
    { category: "reminder_1h", label: "Eine Stunde vorher" },
    { category: "reminder_start", label: "Wenn die Stunde beginnt" },
  ],
};

const FEEDBACK: OptOutGroup = {
  id: "feedback",
  label: "Bitte um Feedback",
  description: "Nach einer Stunde, höchstens einmal pro Woche.",
  items: [{ category: "session_feedback", label: EMAIL_TEMPLATES.session_feedback.label }],
};

const TEACHER_REMINDER: OptOutGroup = {
  id: "lehrkraft",
  label: "Erinnerung vor deinen Stunden",
  description: "Eine Stunde vor jeder Stunde, die du unterrichtest, mit dem Link zum Meeting.",
  items: [{ category: "teacher_reminder_1h", label: EMAIL_TEMPLATES.teacher_reminder_1h.label }],
};

// Gruppen fuer Teilnehmer bzw. Konto-Inhaber
export const PARTICIPANT_GROUPS: OptOutGroup[] = [REMINDERS, FEEDBACK];

// Gruppe fuer Lehrkraefte (Benachrichtigungen kommen je nach Rolle dazu, siehe staffGroups)
export const TEACHER_GROUPS: OptOutGroup[] = [TEACHER_REMINDER];

// Benachrichtigungen an Lehrkraefte und Admins als eine Gruppe (Ereignistypen je nach Rolle).
export function notificationGroup(types: NotificationTypeKey[]): OptOutGroup {
  return {
    id: "benachrichtigungen",
    label: "Benachrichtigungen zu deinen Kursen",
    description: "Ereignisse wie neue Anmeldungen oder Hörproben. Im Bereich „Benachrichtigungen“ erscheinen sie immer.",
    items: types.map((type) => ({
      category: notificationCategory(type),
      label: NOTIFICATION_TYPE_INFO[type].label,
      description: NOTIFICATION_TYPE_INFO[type].description,
    })),
  };
}

// Bezeichnung fuer die Bestaetigung "Abmelden von: ..."
export function categoryLabel(category: OptOutCategory): string {
  if (category.startsWith("notify:")) {
    return `Benachrichtigung: ${NOTIFICATION_TYPE_INFO[category.slice(7) as NotificationTypeKey].label}`;
  }
  return EMAIL_TEMPLATES[category as OptOutKey].label;
}

// Feldname im Formular der Einstellungen (Haken = Mail erwuenscht)
export function fieldName(category: OptOutCategory) {
  return `mail_${category.replace(":", "_")}`;
}
