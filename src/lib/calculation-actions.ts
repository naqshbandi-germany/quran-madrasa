"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";

const cents = z.number().int().min(0).max(100_000_000);
const count = z.number().int().min(0).max(10_000);

const schema = z.object({
  courses: z
    .array(
      z.object({
        courseId: z.string().max(40).nullable(),
        title: z.string().trim().max(200),
        family: z.boolean(),
        priceCents: cents,
        teacherRateCents: cents,
        hoursPerMonth: z.number().min(0).max(1000),
        participants: count,
        fundedPlaces: count,
        maxParticipants: count.nullable(),
        active: z.boolean(),
      }),
    )
    .max(200),
  fixedCosts: z.array(z.object({ label: z.string().trim().max(200), cents })).max(100),
  feePercent: z.number().min(0).max(100),
  feeFixedCents: cents,
  familyTierCents: z.tuple([cents, cents, cents, cents]),
  familyMix: z.tuple([z.number().min(0).max(100), z.number().min(0).max(100), z.number().min(0).max(100)]),
  supportCents: cents,
  sadaqaCents: cents,
});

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
