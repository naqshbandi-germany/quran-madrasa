-- AlterTable
ALTER TABLE "ClassSession" ADD COLUMN     "feedbackRequestSentAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "SessionFeedback" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "participantId" TEXT NOT NULL,
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "contentRating" INTEGER,
    "techRating" INTEGER,
    "answers" JSONB NOT NULL DEFAULT '{}',
    "comments" JSONB NOT NULL DEFAULT '{}',
    "answeredAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SessionFeedback_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SessionFeedbackRecording" (
    "id" TEXT NOT NULL,
    "feedbackId" TEXT NOT NULL,
    "topic" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "durationSec" INTEGER,
    "data" BYTEA,
    "blobPathname" TEXT,
    "consentAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SessionFeedbackRecording_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SessionFeedback_participantId_requestedAt_idx" ON "SessionFeedback"("participantId", "requestedAt");

-- CreateIndex
CREATE UNIQUE INDEX "SessionFeedback_sessionId_participantId_key" ON "SessionFeedback"("sessionId", "participantId");

-- CreateIndex
CREATE INDEX "SessionFeedbackRecording_feedbackId_idx" ON "SessionFeedbackRecording"("feedbackId");

-- CreateIndex
CREATE INDEX "SessionFeedbackRecording_createdAt_idx" ON "SessionFeedbackRecording"("createdAt");

-- AddForeignKey
ALTER TABLE "SessionFeedback" ADD CONSTRAINT "SessionFeedback_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "ClassSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SessionFeedback" ADD CONSTRAINT "SessionFeedback_participantId_fkey" FOREIGN KEY ("participantId") REFERENCES "Participant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SessionFeedbackRecording" ADD CONSTRAINT "SessionFeedbackRecording_feedbackId_fkey" FOREIGN KEY ("feedbackId") REFERENCES "SessionFeedback"("id") ON DELETE CASCADE ON UPDATE CASCADE;
