"use server";

import { Role } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { auth } from "@/auth";
import { generateAccessCode } from "@/lib/course-access";
import { explainFamilyPrice, loadFamilyTiers } from "@/lib/family-pricing";
import { isPlaceholderEmail } from "@/lib/teacher-admin";
import { DEFAULT_TIME_ZONE, isKnownTimeZone } from "@/lib/time-zones";
import type { ActionResult } from "@/lib/account-actions";
import { prisma } from "@/lib/prisma";

async function requireAdmin() {
  const session = await auth();
  if (!session || session.user.role !== Role.ADMIN) {
    throw new Error("Nicht berechtigt.");
  }
  return session;
}

// Lehrer, Admins und Schueler einladen: siehe lib/invite-actions.ts.

function text(formData: FormData, key: string) {
  return String(formData.get(key) ?? "").trim();
}

// Angaben einer Lehrkraft (Detailseite /admin/lehrer/<id>). Gibt fehlerhafte Felder in errors
// zurueck, damit das Formular sie markiert.
export async function updateTeacherProfile(formData: FormData): Promise<ActionResult> {
  await requireAdmin();

  const teacherId = text(formData, "teacherId");
  const name = text(formData, "name").replace(/\s+/g, " ");
  const muslimName = text(formData, "muslimName").replace(/\s+/g, " ") || null;
  let email = text(formData, "email").toLowerCase();
  const zoomEmail = text(formData, "zoomEmail").toLowerCase() || null;
  const bio = text(formData, "bio") || null;
  const timeZoneValue = text(formData, "timeZone");
  // Deutsche Zeit wird als "leer" gespeichert (Standard).
  const timeZone = isKnownTimeZone(timeZoneValue) && timeZoneValue !== DEFAULT_TIME_ZONE ? timeZoneValue : null;

  const errors: Record<string, string> = {};
  if (name.length < 2) errors.name = "Bitte den Namen angeben.";
  else if (name.length > 80) errors.name = "Der Name ist zu lang.";
  if (muslimName && muslimName.length > 80) errors.muslimName = "Der Name ist zu lang.";
  if (!z.string().email().safeParse(email).success) errors.email = "Bitte eine gültige E-Mail-Adresse angeben.";
  if (zoomEmail && !z.string().email().safeParse(zoomEmail).success) {
    errors.zoomEmail = "Bitte eine gültige E-Mail-Adresse angeben (kein Link).";
  }
  if (bio && bio.length > 5000) errors.bio = "Die Vita ist zu lang (höchstens 5000 Zeichen).";

  const before = await prisma.user.findFirst({ where: { id: teacherId, role: Role.TEACHER }, select: { email: true } });
  if (!before) return { ok: false, message: "Lehrkraft nicht gefunden." };
  // Ohne echte Adresse (Platzhalter) darf das Feld leer bleiben, der Platzhalter bleibt dann.
  if (!email && isPlaceholderEmail(before.email)) {
    email = before.email;
    delete errors.email;
  }

  if (!errors.email) {
    const taken = await prisma.user.findFirst({ where: { email, id: { not: teacherId } }, select: { id: true } });
    if (taken) errors.email = "Diese E-Mail-Adresse gehört schon zu einem anderen Konto.";
  }
  const messages = Object.values(errors);
  if (messages.length > 0) {
    return { ok: false, errors, message: messages.length === 1 ? messages[0] : "Bitte die markierten Felder prüfen." };
  }

  // Neue Adresse: Links, die an die alte Adresse gingen, entwerten.
  if (before.email !== email) {
    await prisma.passwordResetToken.deleteMany({ where: { userId: teacherId } });
  }

  await prisma.user.update({
    where: { id: teacherId, role: Role.TEACHER },
    // Das Foto wird getrennt hochgeladen (lib/teacher-photo-actions.ts).
    data: { name, muslimName, email, bio, zoomEmail, timeZone },
  });

  revalidatePath("/admin", "layout");
  revalidatePath("/teacher", "layout");
  revalidatePath("/lehrer");
  // Stundenplan-Zeiten haengen an der Zeitzone der Lehrkraft.
  revalidatePath("/");
  revalidatePath("/quran");
  revalidatePath("/stundenplan");
  revalidatePath("/courses/[slug]", "page");

  return {
    ok: true,
    message:
      before.email !== email
        ? "Gespeichert. Die Anmelde-Adresse ist neu: Bitte unten die Einladung erneut senden."
        : undefined,
  };
}

const updateSiteContentSchema = z.object({
  missionStatement: z.string().max(5000),
});

export async function updateSiteContent(formData: FormData) {
  await requireAdmin();

  const parsed = updateSiteContentSchema.parse({
    missionStatement: formData.get("missionStatement") ?? "",
  });

  await prisma.siteContent.upsert({
    where: { id: "main" },
    create: { id: "main", missionStatement: parsed.missionStatement },
    update: { missionStatement: parsed.missionStatement },
  });

  revalidatePath("/admin", "layout");
  revalidatePath("/ueber-uns");
}

const updateLegalTextsSchema = z.object({
  impressum: z.string().max(20000),
  privacyPolicy: z.string().max(40000),
});

export async function updateLegalTexts(formData: FormData) {
  await requireAdmin();

  const parsed = updateLegalTextsSchema.parse({
    impressum: formData.get("impressum") ?? "",
    privacyPolicy: formData.get("privacyPolicy") ?? "",
  });

  await prisma.siteContent.upsert({
    where: { id: "main" },
    create: { id: "main", ...parsed },
    update: parsed,
  });

  revalidatePath("/admin", "layout");
  revalidatePath("/impressum");
  revalidatePath("/datenschutz");
}

// Betrag in Euro aus einem Formularfeld ("5", "5,00", "29.90") in Cent; leer = null.
const euroField = z
  .string()
  .optional()
  .transform((v) => (v && v.trim() !== "" ? v.trim().replace(",", ".") : null))
  .refine((v) => v === null || /^\d+(\.\d{1,2})?$/.test(v), "Ungültiger Betrag.")
  .transform((v) => (v === null ? null : Math.round(Number(v) * 100)));

const optionalText = z
  .string()
  .optional()
  .transform((v) => (v && v.trim() !== "" ? v.trim() : null));

const stripePriceField = optionalText.refine(
  (v) => v === null || /^price_[A-Za-z0-9]+$/.test(v),
  "Stripe-Preis-IDs beginnen mit price_.",
);

const updateCourseSettingsSchema = z.object({
  courseId: z.string().cuid(),
  price: euroField,
  stripePriceId: stripePriceField,
  signupFee: euroField,
  signupFeePriceId: stripePriceField,
  maxParticipants: z
    .string()
    .optional()
    .transform((v) => (v && v.trim() !== "" ? Number(v) : null))
    .pipe(z.number().int().min(1).max(500).nullable()),
  isHidden: z.boolean(),
  teacherId: z.string().cuid().optional(),
});

// Preis, Stripe-Preise, Teilnehmerbegrenzung und Sichtbarkeit eines Kurses. Ein versteckter Kurs
// bekommt beim ersten Speichern automatisch einen geheimen Zugangscode. Fehler kommen als
// Meldung zurueck (ActionForm/SubmitButton), gespeichert wird dann nichts.
export async function updateCourseSettings(formData: FormData): Promise<ActionResult> {
  await requireAdmin();

  const parsedResult = updateCourseSettingsSchema.safeParse({
    courseId: formData.get("courseId"),
    price: formData.get("price") ?? undefined,
    stripePriceId: formData.get("stripePriceId") ?? undefined,
    signupFee: formData.get("signupFee") ?? undefined,
    signupFeePriceId: formData.get("signupFeePriceId") ?? undefined,
    maxParticipants: formData.get("maxParticipants") ?? undefined,
    isHidden: formData.get("isHidden") === "on",
    teacherId: formData.get("teacherId") || undefined,
  });
  if (!parsedResult.success) {
    const issue = parsedResult.error.issues[0];
    // Alle betroffenen Felder markieren (Schluessel = name des Eingabefelds).
    const errors: Record<string, string> = {};
    for (const i of parsedResult.error.issues) {
      if (typeof i.path[0] === "string") errors[i.path[0]] ??= i.message;
    }
    return {
      ok: false,
      message: `Nicht gespeichert: ${settingsFieldLabel(issue?.path[0])}${issue?.message ?? "ungültige Eingabe."}`,
      errors,
    };
  }
  const parsed = parsedResult.data;

  // Lehrkraft wechseln (nur Lehrkraefte und Admins kommen in Frage).
  if (parsed.teacherId) {
    const teacher = await prisma.user.findFirst({
      where: { id: parsed.teacherId, role: { in: [Role.TEACHER, Role.ADMIN] } },
      select: { id: true },
    });
    if (!teacher) {
      return {
        ok: false,
        message: "Nicht gespeichert: Diese Lehrkraft gibt es nicht.",
        errors: { teacherId: "Diese Lehrkraft gibt es nicht." },
      };
    }
  }

  // Betrag und Preis-ID der Anmeldegebuehr gehoeren zusammen: Stripe berechnet die Preis-ID,
  // die Kursseite zeigt den Betrag. Fehlt eins davon, lieber nachfragen als still verwerfen.
  if (parsed.signupFee && !parsed.signupFeePriceId) {
    return {
      ok: false,
      message: "Nicht gespeichert: Für die Anmeldegebühr fehlt die Stripe-Preis-ID (einmalig, price_…).",
      errors: { signupFeePriceId: "Stripe-Preis-ID fehlt." },
    };
  }
  if (!parsed.signupFee && parsed.signupFeePriceId) {
    return {
      ok: false,
      message:
        "Nicht gespeichert: Zur Stripe-Preis-ID der Gebühr fehlt der Betrag. Bitte unter „Einmalige Anmeldegebühr in €“ denselben Betrag wie in Stripe eintragen (z. B. 5,00).",
      errors: { signupFee: "Betrag fehlt." },
    };
  }

  // Familienpreis braucht einen gestaffelten Stripe-Preis (sonst stimmt die Anzeige nicht).
  if (formData.get("familyPricing") === "on" && parsed.stripePriceId && !(await loadFamilyTiers(parsed.stripePriceId))) {
    return {
      ok: false,
      message: `Nicht gespeichert: Der Stripe-Preis ${parsed.stripePriceId} taugt nicht als Familienpreis. ${await explainFamilyPrice(parsed.stripePriceId)} Nötig ist ein Preis mit Preismodell „Gestaffelt“, monatlich, im selben Stripe-Konto bzw. derselben Sandbox wie der Schlüssel der Website.`,
      errors: { stripePriceId: "Kein gestaffelter Preis." },
    };
  }

  const course = await prisma.course.findUnique({ where: { id: parsed.courseId } });
  if (!course) return { ok: false, message: "Diesen Kurs gibt es nicht mehr." };
  await prisma.course.update({
    where: { id: course.id },
    data: {
      priceCents: parsed.price ?? 0,
      stripePriceId: parsed.stripePriceId,
      signupFeeCents: parsed.signupFee,
      signupFeePriceId: parsed.signupFee ? parsed.signupFeePriceId : null,
      // Das Formular in der Kursverwaltung (Reiter Einstellungen) hat kein Feld dafuer.
      ...(formData.has("maxParticipants") ? { maxParticipants: parsed.maxParticipants } : {}),
      // Nur Formulare mit dem Schalter (Reiter Einstellungen) aendern den Familienpreis.
      ...(formData.has("familyPricingField") ? { familyPricing: formData.get("familyPricing") === "on" } : {}),
      isHidden: parsed.isHidden,
      ...(parsed.teacherId ? { teacherId: parsed.teacherId } : {}),
      accessCode: parsed.isHidden ? (course.accessCode ?? generateAccessCode()) : course.accessCode,
    },
  });

  revalidateCoursePages(course.slug);
  revalidatePath(`/teacher/courses/${course.id}`, "layout");
  return { ok: true };
}

const SETTINGS_FIELD_LABELS: Record<string, string> = {
  price: "Preis pro Monat: ",
  stripePriceId: "Stripe-Preis-ID: ",
  signupFee: "Anmeldegebühr: ",
  signupFeePriceId: "Stripe-Preis-ID der Gebühr: ",
  maxParticipants: "Höchstzahl Teilnehmer: ",
};

function settingsFieldLabel(key: PropertyKey | undefined) {
  return typeof key === "string" ? (SETTINGS_FIELD_LABELS[key] ?? "") : "";
}

// Neuer geheimer Link fuer einen versteckten Kurs; der alte Link funktioniert danach nicht mehr.
export async function regenerateAccessCode(formData: FormData) {
  await requireAdmin();
  const courseId = z.string().cuid().parse(formData.get("courseId"));
  const course = await prisma.course.update({
    where: { id: courseId },
    data: { accessCode: generateAccessCode() },
  });
  revalidateCoursePages(course.slug);
}

function revalidateCoursePages(slug: string) {
  revalidatePath("/admin", "layout");
  revalidatePath("/teacher");
  revalidatePath("/teacher/kurse");
  revalidatePath("/");
  revalidatePath("/quran");
  revalidatePath("/stundenplan");
  revalidatePath("/lehrer");
  revalidatePath(`/courses/${slug}`);
}
