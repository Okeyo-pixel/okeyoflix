"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";

/**
 * Live frame preview for a Live TV card, loaded only once the card is hovered or focused
 * (it is never the default card image). Keeps /live from downloading ~60 frames up front.
 */
export function HoverFrame({ src }: { src: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [on, setOn] = useState(false);

  useEffect(() => {
    const card = ref.current?.closest("a");
    if (!card || on) return;
    const show = () => setOn(true);
    card.addEventListener("pointerenter", show);
    card.addEventListener("focusin", show);
    return () => {
      card.removeEventListener("pointerenter", show);
      card.removeEventListener("focusin", show);
    };
  }, [on]);

  return (
    <span ref={ref} aria-hidden>
      {on && (
        <Image src={src} alt="" fill sizes="300px" className="live-hover-frame object-cover" />
      )}
    </span>
  );
}
