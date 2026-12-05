import fs from "node:fs";
import path from "node:path";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PosterCard } from "@/components/cards/PosterCard";
import { InfoIcon, PlayIcon, PlusIcon, ThumbUpIcon } from "@/components/icons";
import { Row } from "@/components/rows/Row";
import {
  FreeBadge,
  LiveBadge,
  MetaBadge,
  ProviderBadge,
  QualityBadge,
} from "@/components/ui/Badge";
import { Button, CircleButton } from "@/components/ui/Button";
import { Logo } from "@/components/ui/Logo";
import { PosterSkeleton } from "@/components/ui/Skeleton";
import { TEXT_PAIRS, TOKENS } from "@/config/theme";
import { browse } from "@/lib/catalog";
import { toCard, type CardTitle } from "@/lib/card";
import { contrastRatio, wcagLevel } from "@/lib/contrast";
import type { ProvidersByTitle } from "@/lib/types";

export const metadata: Metadata = { title: "Design system", robots: { index: false } };

/** Dev-only style guide for approving the look (docs/ui-spec.md §4). */
export default async function DesignPage() {
  if (process.env.NODE_ENV === "production") notFound();

  const providers = JSON.parse(
    fs.readFileSync(path.join(process.cwd(), "data", "providers.json"), "utf8"),
  ) as ProvidersByTitle;
  const card = (t: Parameters<typeof toCard>[0]): CardTitle => toCard(t, providers[t.id] ?? []);

  const playable = (await browse({ playable: true, kind: "movie", pageSize: 60 }))
    .items.filter((t) => t.posterUrl && t.backdropUrl)
    .slice(0, 8)
    .map(card);
  const catalogOnly = (await browse({ playable: false, pageSize: 60 }))
    .items.filter((t) => t.posterUrl && providers[t.id]?.length)
    .slice(0, 8)
    .map(card);
  const sample = playable.flatMap((p, i) => (catalogOnly[i] ? [catalogOnly[i], p] : [p]));
  const docs = (await browse({ documentary: true, playable: true, pageSize: 12 })).items.map(card);
  const [featured] = sample;

  return (
    <div className="space-y-14 pt-24 pb-10">
      <Section
        title="Design system"
        lead="Netflix layout and behaviour, Positivus palette. Dev only."
      >
        <Logo className="text-4xl" />
      </Section>

      <Section title="Colour tokens">
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {Object.entries(TOKENS).map(([name, hex]) => (
            <li key={name} className="overflow-hidden rounded-md border border-line bg-elevated">
              <div className="h-16" style={{ background: hex }} />
              <div className="p-2 text-xs">
                <div className="font-semibold text-fg">--{name}</div>
                <div className="text-muted">{hex}</div>
              </div>
            </li>
          ))}
        </ul>
      </Section>

      <Section
        title="Contrast (WCAG)"
        lead="Every text/background pair the UI uses. AA needs 4.5:1 for body text."
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-left text-sm">
            <thead className="text-muted">
              <tr>
                <th className="py-2 font-medium">Sample</th>
                <th className="font-medium">Pair</th>
                <th className="font-medium">Use</th>
                <th className="font-medium">Ratio</th>
                <th className="font-medium">Level</th>
              </tr>
            </thead>
            <tbody>
              {TEXT_PAIRS.map((p) => {
                const r = contrastRatio(TOKENS[p.fg], TOKENS[p.bg]);
                const level = wcagLevel(r);
                return (
                  <tr key={`${p.fg}-${p.bg}`} className="border-t border-line">
                    <td className="py-2">
                      <span
                        className="rounded px-2 py-1 font-semibold"
                        style={{ color: TOKENS[p.fg], background: TOKENS[p.bg] }}
                      >
                        Aa
                      </span>
                    </td>
                    <td className="text-fg">
                      {p.fg} on {p.bg}
                    </td>
                    <td className="text-muted">{p.use}</td>
                    <td className="text-fg tabular-nums">{r.toFixed(2)}:1</td>
                    <td className={level === "Fail" ? "text-danger" : "text-accent"}>{level}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Section>

      <Section
        title="Typography"
        lead="Inter. Hero 40–56px bold, row titles 18–20px semibold, card meta 12–13px."
      >
        <div className="space-y-3">
          <p className="text-[40px] leading-tight font-bold md:text-[56px]">
            {featured?.title ?? "Hero title"}
          </p>
          <p className="text-lg font-semibold md:text-xl">Row title · Trending Now</p>
          <p className="max-w-2xl text-base text-fg">
            Body copy for synopses sits on the page background in primary text.
          </p>
          <p className="text-xs text-muted md:text-[13px]">Card meta · 1h 52m · 2019 · HD</p>
        </div>
      </Section>

      <Section title="Buttons">
        <div className="flex flex-wrap items-center gap-3">
          <Button size="lg" icon={<PlayIcon />}>
            Play
          </Button>
          <Button size="lg" variant="secondary" icon={<InfoIcon />}>
            More info
          </Button>
          <Button icon={<PlayIcon />}>Play</Button>
          <Button variant="secondary" icon={<InfoIcon />}>
            More info
          </Button>
          <Button variant="ghost">Ghost</Button>
          <Button disabled>Disabled</Button>
          <CircleButton label="Play" primary>
            <PlayIcon />
          </CircleButton>
          <CircleButton label="Add to My List">
            <PlusIcon />
          </CircleButton>
          <CircleButton label="I like this">
            <ThumbUpIcon />
          </CircleButton>
        </div>
        <p className="mt-3 text-xs text-muted">
          Tab through the buttons to see the lime focus ring.
        </p>
      </Section>

      <Section title="Badges">
        <div className="flex flex-wrap items-center gap-3">
          <FreeBadge />
          <ProviderBadge name="Netflix" />
          <ProviderBadge name="Showmax" />
          <QualityBadge quality="HD" />
          <QualityBadge quality="SD" />
          <LiveBadge />
          <MetaBadge>2024</MetaBadge>
        </div>
      </Section>

      {featured && (
        <Section
          title="Poster card states"
          lead="Default · hover preview (opens after ~400 ms on desktop, ~1.4×) · keyboard focus."
        >
          <div className="flex flex-wrap items-start gap-8 [--n-wide:1.6] [--n:3.3] [--pad:1rem] md:[--n:6] md:[--pad:3rem]">
            <State label="Default">
              <PosterCard card={featured} />
            </State>
            <State label="Hover">
              <PosterCard card={featured} forceState="hover" />
            </State>
            <State label="Focus">
              <PosterCard card={featured} forceState="focus" />
            </State>
            <State label="Loading">
              <PosterSkeleton />
            </State>
          </div>
        </Section>
      )}

      <div className="space-y-6">
        <Row title="Sample row: Free and Where to watch" seeAllHref="/movies">
          {sample.map((c) => (
            <PosterCard key={c.id} card={c} />
          ))}
        </Row>
        <Row title="Continue Watching (16:9 with progress)">
          {docs.slice(0, 8).map((c, i) => (
            <PosterCard
              key={c.id}
              card={c}
              wide
              progress={[0.15, 0.62, 0.4, 0.88, 0.3, 0.5, 0.2, 0.7][i]}
            />
          ))}
        </Row>
        <Row title="Live TV (16:9 with LIVE badge)">
          {docs.slice(8, 12).map((c) => (
            <PosterCard key={c.id} card={c} wide live />
          ))}
        </Row>
      </div>
    </div>
  );
}

function Section({
  title,
  lead,
  children,
}: {
  title: string;
  lead?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="px-4 md:px-12">
      <h2 className="text-xl font-semibold text-fg">{title}</h2>
      {lead && <p className="mt-1 text-sm text-muted">{lead}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function State({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <figure className="space-y-2">
      {children}
      <figcaption className="text-xs text-muted">{label}</figcaption>
    </figure>
  );
}
