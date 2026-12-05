"use client";

import { useEffect, useRef, useState } from "react";
import { PosterCard } from "@/components/cards/PosterCard";
import type { CardTitle } from "@/lib/card";
import { useHistory } from "@/lib/history";
import { exportProfile, importProfile, useList } from "@/lib/prefs-store";
import { useActiveProfile } from "@/lib/profile-store";

/** Cards for ids, in the ids' order (/api/cards takes up to 60 per request). */
function useCards(ids: string[]): CardTitle[] | null {
  const key = ids.join("|");
  const [state, setState] = useState<{ key: string; cards: CardTitle[] } | null>(null);
  useEffect(() => {
    if (!key) return;
    const ctl = new AbortController();
    const list = key.split("|");
    const chunks: string[][] = [];
    for (let i = 0; i < list.length; i += 60) chunks.push(list.slice(i, i + 60));
    Promise.all(
      chunks.map((c) =>
        fetch(`/api/cards?${new URLSearchParams(c.map((id) => ["id", id]))}`, {
          signal: ctl.signal,
        })
          .then((r) => (r.ok ? (r.json() as Promise<{ cards: CardTitle[] }>) : { cards: [] }))
          .then((d) => d.cards),
      ),
    )
      .then((parts) => setState({ key, cards: parts.flat() }))
      .catch(() => {});
    return () => ctl.abort();
  }, [key]);
  if (!key) return [];
  return state?.key === key ? state.cards : null;
}

export function MyListClient() {
  const profile = useActiveProfile();
  const myList = useList(profile, "my-list");
  const { watched } = useHistory(profile);
  const listCards = useCards(myList.slice(0, 300));
  const watchedCards = useCards(watched.slice(0, 120));
  const file = useRef<HTMLInputElement>(null);
  const [note, setNote] = useState<string | null>(null);

  if (profile === undefined) return <div className="h-40" />;
  if (!profile) {
    return <p className="text-muted">Choose a profile to see its list.</p>;
  }

  const download = () => {
    const blob = new Blob([JSON.stringify(exportProfile(profile), null, 2)], {
      type: "application/json",
    });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `okeyoflix-${profile}-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    setNote("Exported this profile's lists and progress.");
  };
  const upload = async (f: File | undefined) => {
    if (!f) return;
    try {
      const added = importProfile(profile, JSON.parse(await f.text()) as unknown);
      setNote(
        added === null
          ? "That file isn't an OkeyoFlix export."
          : `Imported: ${added} new ${added === 1 ? "entry" : "entries"} merged.`,
      );
    } catch {
      setNote("That file couldn't be read.");
    }
    if (file.current) file.current.value = "";
  };

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-3xl font-bold text-fg md:text-4xl">My List</h1>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={download}
            className="h-9 rounded-full border border-line px-4 text-sm font-semibold text-fg hover:bg-hover"
          >
            Export lists
          </button>
          <label className="inline-flex h-9 cursor-pointer items-center rounded-full border border-line px-4 text-sm font-semibold text-fg hover:bg-hover focus-within:ring-2 focus-within:ring-accent">
            Import lists
            <input
              ref={file}
              type="file"
              accept="application/json,.json"
              className="sr-only"
              onChange={(e) => void upload(e.target.files?.[0])}
            />
          </label>
        </div>
      </header>
      {note && (
        <p role="status" className="text-sm text-muted">
          {note}
        </p>
      )}

      <Section
        title="Saved"
        cards={listCards}
        empty="Nothing saved yet. Use + on any title to add it here."
      />
      <Section
        title="Watched"
        cards={watchedCards}
        empty="Titles you play here, or mark \u201cI\u2019ve watched this\u201d, appear here."
      />
    </div>
  );
}

function Section({
  title,
  cards,
  empty,
}: {
  title: string;
  cards: CardTitle[] | null;
  empty: string;
}) {
  return (
    <section aria-label={title} className="space-y-3">
      <h2 className="text-lg font-semibold text-fg">{title}</h2>
      {cards === null ? (
        <div className="h-40 rounded-md bg-elevated" />
      ) : cards.length === 0 ? (
        <p className="text-muted">{empty}</p>
      ) : (
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-5 md:gap-3 lg:grid-cols-6 xl:grid-cols-8">
          {cards.map((c) => (
            <PosterCard key={c.id} card={c} fluid />
          ))}
        </div>
      )}
    </section>
  );
}
