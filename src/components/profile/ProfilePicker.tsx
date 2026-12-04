"use client";

import { PROFILE_META, PROFILE_ORDER } from "@/config/profile-meta";
import { setActiveProfile } from "@/lib/profile-store";
import type { ProfileId } from "@/lib/types";
import { Logo } from "@/components/ui/Logo";
import { ProfileAvatar } from "./ProfileAvatar";

/** "Who's watching?" (docs/ui-spec.md §3): centred grid; hover = lime border + scale. */
export function ProfilePicker({ redirectTo }: { redirectTo?: string }) {
  const choose = (id: ProfileId) => {
    setActiveProfile(id);
    // Full navigation so the server renders the newly chosen profile's home.
    if (redirectTo) window.location.assign(redirectTo);
  };
  return (
    <div className="flex min-h-svh flex-col">
      <header className="px-4 py-5 md:px-12">
        <Logo className="text-xl md:text-2xl" />
      </header>
      <div className="flex flex-1 flex-col items-center justify-center px-4 pb-24">
        <h1 className="mb-8 text-center text-3xl font-medium text-fg md:mb-10 md:text-5xl">
          Who&apos;s watching?
        </h1>
        <ul className="flex flex-wrap justify-center gap-4 md:gap-8">
          {PROFILE_ORDER.map((id) => {
            const p = PROFILE_META[id];
            return (
              <li key={id}>
                <button
                  type="button"
                  onClick={() => choose(id)}
                  className="group flex flex-col items-center gap-3 rounded-lg outline-none"
                >
                  <ProfileAvatar
                    profile={p}
                    size="lg"
                    className="border-[3px] border-transparent transition-[border-color,transform] duration-200 ease-out group-hover:border-accent group-focus-visible:border-accent motion-safe:group-hover:scale-105 motion-safe:group-focus-visible:scale-105"
                  />
                  <span className="text-sm text-muted transition-colors group-hover:text-fg group-focus-visible:text-fg md:text-lg">
                    {p.displayName}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
