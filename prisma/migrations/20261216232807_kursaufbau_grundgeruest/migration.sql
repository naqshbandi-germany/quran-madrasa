-- CreateEnum
CREATE TYPE "CourseContentMode" AS ENUM ('OFF', 'TEAM', 'ON');

-- CreateEnum
CREATE TYPE "CourseFormat" AS ENUM ('TOPICS', 'WEEKS');

-- CreateEnum
CREATE TYPE "SectionAudience" AS ENUM ('PARTICIPANTS', 'GUESTS', 'PUBLIC');

-- CreateEnum
CREATE TYPE "CourseItemType" AS ENUM ('PAGE', 'TEXT', 'LINK');

-- CreateEnum
CREATE TYPE "CompletionRule" AS ENUM ('NONE', 'MANUAL', 'VIEW');

-- CreateTable
CREATE TABLE "CourseContentSettings" (
    "courseId" TEXT NOT NULL,
    "mode" "CourseContentMode" NOT NULL DEFAULT 'OFF',
    "format" "CourseFormat" NOT NULL DEFAULT 'TOPICS',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CourseContentSettings_pkey" PRIMARY KEY ("courseId")
);

-- CreateTable
CREATE TABLE "CourseSection" (
    "id" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "parentId" TEXT,
    "title" TEXT NOT NULL,
    "summary" TEXT,
    "position" INTEGER NOT NULL,
    "isHidden" BOOLEAN NOT NULL DEFAULT false,
    "availableFrom" TIMESTAMP(3),
    "audience" "SectionAudience" NOT NULL DEFAULT 'PARTICIPANTS',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CourseSection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CourseItem" (
    "id" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "sectionId" TEXT NOT NULL,
    "type" "CourseItemType" NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT,
    "url" TEXT,
    "position" INTEGER NOT NULL,
    "isHidden" BOOLEAN NOT NULL DEFAULT false,
    "availableFrom" TIMESTAMP(3),
    "sessionId" TEXT,
    "completion" "CompletionRule" NOT NULL DEFAULT 'NONE',
    "settings" JSONB NOT NULL DEFAULT '{}',
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CourseItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CourseSection_courseId_position_idx" ON "CourseSection"("courseId", "position");

-- CreateIndex
CREATE INDEX "CourseItem_sectionId_position_idx" ON "CourseItem"("sectionId", "position");

-- CreateIndex
CREATE INDEX "CourseItem_courseId_idx" ON "CourseItem"("courseId");

-- CreateIndex
CREATE INDEX "CourseItem_sessionId_idx" ON "CourseItem"("sessionId");

-- AddForeignKey
ALTER TABLE "CourseContentSettings" ADD CONSTRAINT "CourseContentSettings_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CourseSection" ADD CONSTRAINT "CourseSection_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CourseSection" ADD CONSTRAINT "CourseSection_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "CourseSection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CourseItem" ADD CONSTRAINT "CourseItem_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CourseItem" ADD CONSTRAINT "CourseItem_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "CourseSection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CourseItem" ADD CONSTRAINT "CourseItem_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "ClassSession"("id") ON DELETE SET NULL ON UPDATE CASCADE;
