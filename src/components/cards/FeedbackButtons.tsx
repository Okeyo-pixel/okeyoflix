"use client";

import { CircleButton } from "@/components/ui/Button";
import { CheckIcon, EyeOffIcon, PlusIcon, ThumbDownIcon, ThumbUpIcon } from "@/components/icons";
import { toggleInList, useList } from "@/lib/prefs-store";
import { useActiveProfile } from "@/lib/profile-store";

/**
 * My List, thumbs-up, thumbs-down and "Not for me" (NEXT_STEPS §7.4), saved per profile.
 * They feed the taste engine (Phase 8); "Not for me" also hides the title from this profile
 * for good (rows, hero, grids).
 */
export function FeedbackButtons({ id, title }: { id: string; title: string }) {
  const profile = useActiveProfile();
  const inList = useList(profile, "my-list").includes(id);
  const liked = useList(profile, "liked").includes(id);
  const disliked = useList(profile, "disliked").includes(id);
  if (!profile) return null;
  return (
    <>
      <CircleButton
        label={inList ? `Remove ${title} from My List` : `Add ${title} to My List`}
        onClick={() => toggleInList(profile, "my-list", id)}
      >
        {inList ? <CheckIcon /> : <PlusIcon />}
      </CircleButton>
      <CircleButton
        label={liked ? "Remove thumbs-up" : "I like this"}
        onClick={() => toggleInList(profile, "liked", id)}
      >
        <ThumbUpIcon fill={liked ? "currentColor" : "none"} />
      </CircleButton>
      <CircleButton
        label={disliked ? "Remove thumbs-down" : "Not my thing"}
        onClick={() => toggleInList(profile, "disliked", id)}
      >
        <ThumbDownIcon fill={disliked ? "currentColor" : "none"} />
      </CircleButton>
      <CircleButton
        label={`Not for me: hide ${title}`}
        onClick={() => toggleInList(profile, "hidden", id)}
      >
        <EyeOffIcon />
      </CircleButton>
    </>
  );
}

/** Title page: "Hidden" notice with undo, shown when the profile marked it "Not for me". */
export function HiddenNotice({ id }: { id: string }) {
  const profile = useActiveProfile();
  const hidden = useList(profile, "hidden").includes(id);
  if (!profile || !hidden) return null;
  return (
    <p className="rounded-md border border-line bg-elevated px-3 py-2 text-sm text-muted">
      Hidden from your rows (Not for me).{" "}
      <button
        type="button"
        className="font-semibold text-fg underline"
        onClick={() => toggleInList(profile, "hidden", id)}
      >
        Undo
      </button>
    </p>
  );
}
