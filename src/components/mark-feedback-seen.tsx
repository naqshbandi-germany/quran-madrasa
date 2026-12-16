"use client";

import { useEffect } from "react";

import { markFeedbackSeenAction } from "@/lib/feedback-seen-action";

// Markiert das Feedback als gesehen, sobald die Seite wirklich angezeigt wurde.
export function MarkFeedbackSeen({ sessionId }: { sessionId: string }) {
  useEffect(() => {
    void markFeedbackSeenAction(sessionId);
  }, [sessionId]);
  return null;
}
