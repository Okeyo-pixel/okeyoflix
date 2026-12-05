"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ExternalIcon, PlayIcon } from "@/components/icons";
import { Button, ButtonLink } from "@/components/ui/Button";

/**
 * The big Play button, shown ONLY for titles that play in-site (catalog-only titles get the
 * Where to watch panel instead). Sensitive titles ask first (NEXT_STEPS §6.2).
 */
export function PlayAction({
  slug,
  title,
  sensitive,
  label = "Play",
  episodeId,
}: {
  slug: string;
  title: string;
  sensitive: boolean;
  label?: string;
  episodeId?: string;
}) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const href = `/watch/${slug}${episodeId ? `?e=${encodeURIComponent(episodeId)}` : ""}`;

  if (!sensitive) {
    return (
      <ButtonLink href={href} size="lg" icon={<PlayIcon />} aria-label={`${label}: ${title}`}>
        {label}
      </ButtonLink>
    );
  }
  if (!confirming) {
    return (
      <Button size="lg" icon={<PlayIcon />} onClick={() => setConfirming(true)}>
        {label}
      </Button>
    );
  }
  return (
    <div role="alertdialog" aria-label="Sensitive content" className="space-y-2 text-sm">
      <p className="text-fg">This title contains sensitive content. Continue?</p>
      <div className="flex gap-2">
        <Button autoFocus onClick={() => router.push(href)}>
          Continue
        </Button>
        <Button variant="secondary" onClick={() => setConfirming(false)}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

/**
 * Catalog-only titles: jumps to the Kenya panel. A scroll, not a #hash link, so it adds no
 * history entry (Back must still close the modal).
 */
export function WhereToWatchButton() {
  return (
    <Button
      size="lg"
      icon={<ExternalIcon />}
      onClick={(e) =>
        // Scoped to this title's panel (closed modals stay in the DOM, hidden).
        e.currentTarget
          .closest("article")
          ?.querySelector("[data-where-to-watch]")
          ?.scrollIntoView({
            behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
              ? "auto"
              : "smooth",
            block: "start",
          })
      }
    >
      Where to watch
    </Button>
  );
}
