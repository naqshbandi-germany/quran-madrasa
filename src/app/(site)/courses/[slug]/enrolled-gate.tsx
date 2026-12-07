"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";

import { isEnrolledInCourse } from "@/lib/waitlist-actions";

// Ersetzt Anmelde-Knopf bzw. Wartelisten-Formular durch einen Hinweis, wenn das angemeldete
// Konto schon in diesem Kurs eingeschrieben ist. Die Kursseite ist statisch, daher die
// Abfrage im Browser; bis zur Antwort bleibt der normale Inhalt stehen.
export function EnrolledGate({
  courseId,
  children,
}: {
  courseId: string;
  children: ReactNode;
}) {
  const [enrolled, setEnrolled] = useState(false);

  useEffect(() => {
    let active = true;
    isEnrolledInCourse(courseId)
      .then((result) => {
        if (active) setEnrolled(result);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [courseId]);

  if (!enrolled) return <>{children}</>;

  return (
    <div
      role="status"
      className="border border-azure-200 bg-azure-50 p-6 text-azure-900"
    >
      <p className="font-semibold">
        Du bist in diesem Kurs bereits angemeldet.
      </p>
      <p className="mt-1 text-sm">
        Deine Termine und Kursinhalte findest du in deinem{" "}
        <Link
          href="/dashboard"
          className="font-medium underline underline-offset-2"
        >
          Dashboard
        </Link>
        .
      </p>
    </div>
  );
}
