"use client";

import { useState } from "react";
import { ActionButton } from "@/components/submit-button";

export function ManageBillingButton() {
  const [loading, setLoading] = useState(false);

  async function handleClick() {
    setLoading(true);
    try {
      const res = await fetch("/api/stripe/portal", { method: "POST" });
      const data = await res.json();
      if (data.url) {
        window.location.href = data.url;
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <ActionButton
      type="button"
      onClick={handleClick}
      pending={loading}
      pendingLabel="Einen Moment …"
      className="btn-primary btn-display px-5 py-2.5"
    >
      Zum Kundenportal (kündigen / Zahlungsdaten ändern)
    </ActionButton>
  );
}
