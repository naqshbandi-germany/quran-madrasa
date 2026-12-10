import Link from "next/link";

type Unseen = { id: string; courseId: string; count: number };

// Hinweis "Neues Feedback (n)" an einem Kurs in der Kursliste. Bei einer Stunde direkt zum
// Feedback dieser Stunde, bei mehreren zur Liste "Neues Feedback" im Reiter "Sitzungen".
export function NewFeedbackLink({ courseId, unseen }: { courseId: string; unseen: Unseen[] }) {
  const sessions = unseen.filter((u) => u.courseId === courseId);
  if (sessions.length === 0) return null;
  const total = sessions.reduce((sum, s) => sum + s.count, 0);
  const href =
    sessions.length === 1
      ? `/teacher/courses/${courseId}/sitzungen/${sessions[0].id}#feedback`
      : `/teacher/courses/${courseId}/sitzungen#neues-feedback`;
  return (
    <Link
      href={href}
      className="inline-flex items-center gap-1.5 bg-azure-800 px-2 py-0.5 text-xs font-semibold text-white hover:bg-azure-700"
    >
      Neues Feedback ({total})
    </Link>
  );
}
