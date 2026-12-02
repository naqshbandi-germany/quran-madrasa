"use server";

import { Role } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { auth } from "@/auth";
import { generateAccessCode } from "@/lib/course-access";
import { explainFamilyPrice, loadFamilyTiers } from "@/lib/family-pricing";
import { DEFAULT_TIME_ZONE, isKnownTimeZone } from "@/lib/time-zones";
import { prisma } from "@/lib/prisma";

async function requireAdmin() {
  const session = await auth();
  if (!session || session.user.role !== Role.ADMIN) {
    throw new Error("Nicht berechtigt.");
  }
  return session;
}

// Lehrer, Admins und Schueler einladen: siehe lib/invite-actions.ts.

const updateTeacherProfileSchema = z.object({
  teacherId: z.string().cuid(),
  email: z.string().trim().toLowerCase().email(),
  bio: z
    .string()
    .optional()
    .transform((v) => (v && v.trim() !== "" ? v.trim() : null)),
  zoomEmail: z
    .string()
    .optional()
    .transform((v) => (v && v.trim() !== "" ? v.trim().toLowerCase() : null))
    .refine((v) => !v || z.string().email().safeParse(v).success, "Muss eine gültige E-Mail sein."),
});

export async function updateTeacherProfile(formData: FormData) {
  await requireAdmin();

  const parsed = updateTeacherProfileSchema.parse({
    teacherId: formData.get("teacherId"),
    email: formData.get("email"),
    bio: formData.get("bio"),
    zoomEmail: formData.get("zoomEmail"),
  });
  const timeZoneValue = String(formData.get("timeZone") ?? "");
  // Deutsche Zeit wird als "leer" gespeichert (Standard).
  const timeZone = isKnownTimeZone(timeZoneValue) && timeZoneValue !== DEFAULT_TIME_ZONE ? timeZoneValue : null;

  const taken = await prisma.user.findFirst({
    where: { email: parsed.email, id: { not: parsed.teacherId } },
    select: { id: true },
  });
  if (taken) redirect("/admin/lehrer?einladung=vergeben");

  // Neue Adresse: Links, die an die alte Adresse gingen, entwerten.
  const before = await prisma.user.findUnique({ where: { id: parsed.teacherId }, select: { email: true } });
  if (before && before.email !== parsed.email) {
    await prisma.passwordResetToken.deleteMany({ where: { userId: parsed.teacherId } });
  }

  await prisma.user.update({
    where: { id: parsed.teacherId, role: Role.TEACHER },
    // Das Foto wird getrennt hochgeladen (lib/teacher-photo-actions.ts).
    data: { email: parsed.email, bio: parsed.bio, zoomEmail: parsed.zoomEmail, timeZone },
  });

  revalidatePath("/admin", "layout");
  revalidatePath("/lehrer");
  // Stundenplan-Zeiten haengen an der Zeitzone der Lehrkraft.
  revalidatePath("/");
  revalidatePath("/quran");
  revalidatePath("/stundenplan");
  revalidatePath("/courses/[slug]", "page");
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
// bekommt beim ersten Speichern automatisch einen geheimen Zugangscode.
export async function updateCourseSettings(formData: FormData) {
  await requireAdmin();

  const parsed = updateCourseSettingsSchema.parse({
    courseId: formData.get("courseId"),
    price: formData.get("price") ?? undefined,
    stripePriceId: formData.get("stripePriceId") ?? undefined,
    signupFee: formData.get("signupFee") ?? undefined,
    signupFeePriceId: formData.get("signupFeePriceId") ?? undefined,
    maxParticipants: formData.get("maxParticipants") ?? undefined,
    isHidden: formData.get("isHidden") === "on",
    teacherId: formData.get("teacherId") || undefined,
  });
  // Fehler als Hinweis oben im Reiter Einstellungen statt einer Fehlerseite.
  const fail = (message: string): never =>
    redirect(`/teacher/courses/${parsed.courseId}/einstellungen?fehler=${encodeURIComponent(message)}`);
  // Lehrkraft wechseln (nur Lehrkraefte und Admins kommen in Frage).
  if (parsed.teacherId) {
    const teacher = await prisma.user.findFirst({
      where: { id: parsed.teacherId, role: { in: [Role.TEACHER, Role.ADMIN] } },
      select: { id: true },
    });
    if (!teacher) fail("Diese Lehrkraft gibt es nicht.");
  }

  if (parsed.signupFee && !parsed.signupFeePriceId) {
    fail("Für die Anmeldegebühr wird eine Stripe-Preis-ID (einmalig) benötigt.");
  }

  // Familienpreis braucht einen gestaffelten Stripe-Preis (sonst stimmt die Anzeige nicht).
  if (formData.get("familyPricing") === "on" && parsed.stripePriceId && !(await loadFamilyTiers(parsed.stripePriceId))) {
    fail(
      `Nicht gespeichert: Der Stripe-Preis ${parsed.stripePriceId} taugt nicht als Familienpreis. ${await explainFamilyPrice(parsed.stripePriceId!)} Nötig ist ein Preis mit Preismodell „Gestaffelt“, monatlich, im selben Stripe-Konto bzw. derselben Sandbox wie der Schlüssel der Website.`,
    );
  }

  const course = await prisma.course.findUniqueOrThrow({ where: { id: parsed.courseId } });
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
  // Aus dem Reiter Einstellungen: Erfolg anzeigen (und eine alte Fehlermeldung in der Adresse loswerden).
  if (formData.get("from") === "einstellungen") {
    redirect(`/teacher/courses/${course.id}/einstellungen?hinweis=${encodeURIComponent("Gespeichert.")}`);
  }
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
