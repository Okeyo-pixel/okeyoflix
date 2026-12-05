import Image from "next/image";
import Link from "next/link";
import type { EntityHit } from "@/lib/smart-search";

/**
 * People, companies, services, channels and leagues in search results (BUILD_PLAN Phase 7):
 * round image (photo / logo) or initials, name, and "Actor · 42 titles". Links to the
 * entity's filtered grid page.
 */
export function EntityList({
  entities,
  large = false,
}: {
  entities: EntityHit[];
  large?: boolean;
}) {
  const size = large ? 72 : 48;
  return (
    <ul className="flex flex-wrap gap-3">
      {entities.map((e) => (
        <li key={`${e.kind}:${e.id}`}>
          <Link
            href={e.href}
            className="flex items-center gap-3 rounded-full border border-line bg-elevated py-1.5 pr-5 pl-1.5 hover:bg-hover focus-visible:outline-2 focus-visible:outline-accent"
          >
            <span
              className="grid shrink-0 place-items-center overflow-hidden rounded-full bg-hover text-sm font-bold text-fg"
              style={{ width: size, height: size }}
            >
              {e.image ? (
                <Image
                  src={e.image}
                  alt=""
                  width={size}
                  height={size}
                  className={
                    e.kind === "person"
                      ? "size-full object-cover"
                      : "size-full bg-white object-contain p-1"
                  }
                />
              ) : (
                <span aria-hidden>{initials(e.name)}</span>
              )}
            </span>
            <span className="min-w-0">
              <span className={`block font-semibold text-fg ${large ? "text-lg" : "text-sm"}`}>
                {e.name}
              </span>
              <span className="block text-xs text-muted">
                {e.sub} · {e.n.toLocaleString()} {e.n === 1 ? "title" : "titles"}
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");
}
