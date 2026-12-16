-- AlterEnum
ALTER TYPE "NotificationType" ADD VALUE 'SESSION_FEEDBACK_RECEIVED';

-- AlterTable
ALTER TABLE "SessionFeedback" ADD COLUMN     "notifiedAt" TIMESTAMP(3),
ADD COLUMN     "seenAt" TIMESTAMP(3);
