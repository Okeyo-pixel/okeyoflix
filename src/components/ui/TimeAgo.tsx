"use client";

import { useEffect, useState } from "react";

/** "3 h ago" for an ISO time; renders nothing until mounted (no server/client clock mismatch). */
export function TimeAgo({ iso }: { iso: string }) {
  const [text, setText] = useState("");
  useEffect(() => {
    const tick = () => {
      const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
      setText(
        m < 1
          ? "just now"
          : m < 60
            ? `${m} min ago`
            : m < 2880
              ? `${Math.round(m / 60)} h ago`
              : `${Math.round(m / 1440)} days ago`,
      );
    };
    tick();
    const id = window.setInterval(tick, 60000);
    return () => window.clearInterval(id);
  }, [iso]);
  return text ? <span className="text-muted">({text})</span> : null;
}
