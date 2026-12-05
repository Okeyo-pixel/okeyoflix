// Hero "shuffle deck" (BUILD_PLAN Phase 4): every page load deals the NEXT title of a
// per-visitor shuffled deck; no title repeats until the whole deck has been shown, then a new
// shuffle starts (never with the title that ended the old cycle). The shuffle is a seeded
// bijection over positions (Feistel network + cycle walking), so the cookie only holds numbers:
// seed, position and the pool version. Explore interleaves ~3 free heroes with 1 paid hero.

/** Cookie state for one scope. */
export interface DeckState {
  v: string;
  /** Per deck: seed and next position. Index = deck id (0 paid, 1 free, 2 mixed). */
  seeds: [number, number, number];
  pos: [number, number, number];
  /** Deals so far (drives the 3 free : 1 paid pattern). */
  k: number;
}

export const deckCookieName = (scope: string): string =>
  `okeyoflix-deck-${scope.replace(/[^a-z0-9-]/gi, "-")}`;

export function parseDeckState(raw: string | undefined, version: string): DeckState | null {
  if (!raw) return null;
  const p = raw.split(".");
  if (p.length !== 8 || p[0] !== version) return null;
  const n = p.slice(1).map(Number);
  if (n.some((x) => !Number.isInteger(x) || x < 0)) return null;
  return { v: p[0], seeds: [n[0], n[1], n[2]], pos: [n[3], n[4], n[5]], k: n[6] };
}

export function serializeDeckState(s: DeckState): string {
  return [s.v, ...s.seeds, ...s.pos, s.k].join(".");
}

export function newDeckState(version: string): DeckState {
  const r = () => Math.floor(Math.random() * 0x7fffffff);
  return { v: version, seeds: [r(), r(), r()], pos: [0, 0, 0], k: 0 };
}

// ------------------------------------------------------------------ permutation

function mix(x: number, seed: number, round: number): number {
  let h = Math.imul(x ^ seed, 0x9e3779b1) ^ Math.imul(round + 1, 0x85ebca6b);
  h ^= h >>> 15;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 13;
  return h >>> 0;
}

/** Bijection on [0, n): position → deck index, for a given seed. */
export function permute(i: number, n: number, seed: number): number {
  if (n <= 1) return 0;
  let bits = 1;
  while (1 << bits < n) bits++;
  const half = Math.ceil(bits / 2);
  const mask = (1 << half) - 1;
  let x = i;
  // Cycle walking: re-apply until the result falls inside [0, n).
  do {
    let l = x >>> half;
    let r = x & mask;
    for (let round = 0; round < 4; round++) {
      const f = mix(r, seed, round) & mask;
      [l, r] = [r, (l ^ f) & mask];
    }
    x = (l << half) | r;
  } while (x >= n);
  return x;
}

/**
 * Deal the next card of deck `d` (size n): returns its index and advances the state. At the
 * end of a cycle, reshuffles with a new seed whose first card isn't the old cycle's last.
 */
export function dealIndex(s: DeckState, d: 0 | 1 | 2, n: number): number {
  if (s.pos[d] >= n) {
    const last = permute(n - 1, n, s.seeds[d]);
    let seed = (Math.imul(s.seeds[d] + 1, 0x2545f491) >>> 1) & 0x7fffffff;
    while (n > 1 && permute(0, n, seed) === last) seed = (seed + 1) & 0x7fffffff;
    s.seeds[d] = seed;
    s.pos[d] = 0;
  }
  const idx = permute(s.pos[d], n, s.seeds[d]);
  s.pos[d]++;
  return idx;
}
