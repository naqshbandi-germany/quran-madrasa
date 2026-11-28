-- Stufe bei Quran-Kursen (Einstufung, Level 1-3).

-- CreateEnum
CREATE TYPE "QuranStage" AS ENUM ('ASSESSMENT', 'LEVEL_1', 'LEVEL_2', 'LEVEL_3');

-- AlterTable
ALTER TABLE "Course" ADD COLUMN "quranStage" "QuranStage";

-- Bestehende Quran-Kurse anhand von Titel oder Level einordnen.
UPDATE "Course" SET "quranStage" = 'LEVEL_1'
WHERE ("title" ILIKE '%quran%' OR "category" ILIKE '%quran%') AND ("title" ~* 'level\s*1\M' OR "level" ~* 'level\s*1\M');
UPDATE "Course" SET "quranStage" = 'LEVEL_2'
WHERE ("title" ILIKE '%quran%' OR "category" ILIKE '%quran%') AND ("title" ~* 'level\s*2\M' OR "level" ~* 'level\s*2\M');
UPDATE "Course" SET "quranStage" = 'LEVEL_3'
WHERE ("title" ILIKE '%quran%' OR "category" ILIKE '%quran%') AND ("title" ~* 'level\s*3\M' OR "level" ~* 'level\s*3\M');
