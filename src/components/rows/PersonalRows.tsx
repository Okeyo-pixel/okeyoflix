"use client";

import { useEffect, useMemo, useState } from "react";
import { PosterCard } from "@/components/cards/PosterCard";
import { RemovableCard } from "@/components/cards/RemovableCard";
import { Row } from "@/components/rows/Row";
import type { CardTitle } from "@/lib/card";
import { useHistory } from "@/lib/history";
import { useFreeOnly, useList } from "@/lib/prefs-store";
import { useActiveProfile } from "@/lib/profile-store";
import { removeFromHistory } from "@/lib/removals";

interface Suggestions {
  topPicks: CardTitle[];
  because: { title: string; cards: CardTitle[] } | null;
}

/**
 * Personal rows (BUILD_PLAN Phase 8), built in the browser from this profile's history:
 * Continue Watching, Top Picks for You and Because You Watched X. Each row is hidden while
 * empty, so a profile without history just sees its taste rows.
 */
export function PersonalRows() {
  const profile = useActiveProfile();
  const freeOnly = useFreeOnly(profile);
  const { continueWatching, watched } = useHistory(profile);
  const myList = useList(profile, "my-list");
  const liked = useList(profile, "liked");
  const disliked = useList(profile, "disliked");
  const hidden = useList(profile, "hidden");

  const cwIds = continueWatching.slice(0, 30).map((x) => x.id);
  const cwKey = cwIds.join("|");
  const [cwCards, setCwCards] = useState<{ key: string; cards: CardTitle[] } | null>(null);
  useEffect(() => {
    if (!cwKey) return;
    const ctl = new AbortController();
    const q = new URLSearchParams(cwKey.split("|").map((id) => ["id", id]));
    fetch(`/api/cards?${q}`, { signal: ctl.signal })
      .then((r) => (r.ok ? (r.json() as Promise<{ cards: CardTitle[] }>) : null))
      .then((d) => d && setCwCards({ key: cwKey, cards: d.cards }))
      .catch(() => {});
    return () => ctl.abort();
  }, [cwKey]);

  const signalKey = JSON.stringify([
    profile,
    watched.slice(0, 40),
    myList,
    liked,
    disliked,
    hidden,
  ]);
  const [sugg, setSugg] = useState<{ key: string; data: Suggestions } | null>(null);
  useEffect(() => {
    const [p, w, m, l, d, h] = JSON.parse(signalKey) as [string | null, ...string[][]];
    if (!p || w.length + m.length + l.length === 0) return;
    const ctl = new AbortController();
    fetch("/api/suggest", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ profile: p, watched: w, myList: m, liked: l, disliked: d, hidden: h }),
      signal: ctl.signal,
    })
      .then((r) => (r.ok ? (r.json() as Promise<Suggestions>) : null))
      .then((data) => data && setSugg({ key: signalKey, data }))
      .catch(() => {});
    return () => ctl.abort();
  }, [signalKey]);

  const frac = useMemo(
    () => new Map(continueWatching.map((x) => [x.id, x.frac])),
    [continueWatching],
  );
  if (!profile) return null;
  const keep = (c: CardTitle) => !hidden.includes(c.id) && (!freeOnly || c.playable);
  const cw = cwKey && cwCards?.key === cwKey ? cwCards.cards.filter(keep) : [];
  const picks = sugg?.key === signalKey ? sugg.data.topPicks.filter(keep) : [];
  const because = sugg?.key === signalKey ? sugg.data.because : null;
  const becauseCards = because ? because.cards.filter(keep) : [];

  return (
    <>
      {cw.length > 0 && (
        <Row title="Continue Watching">
          {cw.map((c) => (
            <RemovableCard
              key={c.id}
              label={`Remove ${c.title} from history`}
              onRemove={() => removeFromHistory(profile, c.id, c.title)}
            >
              <PosterCard card={c} wide progress={frac.get(c.id) || undefined} />
            </RemovableCard>
          ))}
        </Row>
      )}
      {picks.length >= 4 && (
        <Row title="Top Picks for You">
          {picks.map((c) => (
            <PosterCard key={c.id} card={c} />
          ))}
        </Row>
      )}
      {because && becauseCards.length >= 4 && (
        <Row title={`Because You Watched ${because.title}`}>
          {becauseCards.map((c) => (
            <PosterCard key={c.id} card={c} />
          ))}
        </Row>
      )}
    </>
  );
}
