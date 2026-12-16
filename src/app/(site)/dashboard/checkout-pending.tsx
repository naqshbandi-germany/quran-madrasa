"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

// Nach der Zahlung: Die Einschreibung entsteht, sobald Stripe die Website per Webhook
// benachrichtigt (meist nach wenigen Sekunden). Bis dahin laedt die Seite alle 3 Sekunden neu.
export function CheckoutPending() {
  const router = useRouter();
  const [waited, setWaited] = useState(0);

  useEffect(() => {
    if (waited >= 45) return;
    const timer = setTimeout(() => {
      router.refresh();
      setWaited((w) => w + 3);
    }, 3000);
    return () => clearTimeout(timer);
  }, [waited, router]);

  return (
    <p role="status" className="border border-azure-200 bg-azure-50 px-4 py-3 text-sm text-brand-900">
      {waited < 45
        ? "Danke, deine Zahlung ist eingegangen. Wir tragen dich gerade in den Kurs ein, das dauert nur wenige Sekunden …"
        : "Danke, deine Zahlung ist eingegangen. Die Einschreibung dauert etwas länger als üblich. Du bekommst eine Bestätigung per E-Mail, sobald alles eingetragen ist."}
    </p>
  );
}
