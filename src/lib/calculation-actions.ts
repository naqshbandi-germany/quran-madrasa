"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { auth } from "@/auth";
import { QURAN_MAX_PARTICIPANTS, type CalcInput } from "@/lib/calculation";
import { prisma } from "@/lib/prisma";

const cents = z.number().int().min(0).max(100_000_000);

const kind = z.object({
  coursesMin: z.number().int().min(0).max(10_000),
  coursesMax: z.number().int().min(0).max(10_000),
  participants: z.number().min(0).max(10_000),
  teacherRateCents: cents,
  hoursPerWeek: z.number().min(0).max(168),
  currentPriceCents: cents.nullable(),
});

const schema = z.object({
  kinds: z.object({
    quran: kind.extend({ participants: z.number().min(0).max(QURAN_MAX_PARTICIPANTS) }),
    knowledge: kind,
    private: kind.extend({ participants: z.literal(1) }),
  }),
  fixedCosts: z
    .array(z.object({ label: z.string().trim().max(200), cents, interval: z.enum(["month", "year"]) }))
    .max(100),
  feePercent: z.number().min(0).max(100),
  feeFixedCents: cents,
  supportCents: cents,
  sadaqaCents: cents,
}) satisfies z.ZodType<CalcInput>;

export type SaveCalculationResult = { ok: boolean; message: string };

// Speichert den Stand der Kalkulation (nur Admins). Es gibt einen gemeinsamen Stand fuer alle Admins.
export async function saveCalculation(data: unknown): Promise<SaveCalculationResult> {
  const session = await auth();
  if (session?.user.role !== "ADMIN") return { ok: false, message: "Nicht berechtigt." };
  const parsed = schema.safeParse(data);
  if (!parsed.success) return { ok: false, message: "Ungültige Eingaben, bitte die Felder prüfen." };
  await prisma.calculationScenario.upsert({
    where: { id: "main" },
    create: { id: "main", data: parsed.data, updatedById: session.user.id },
    update: { data: parsed.data, updatedById: session.user.id },
  });
  revalidatePath("/admin/kalkulation");
  return { ok: true, message: "Gespeichert." };
}
