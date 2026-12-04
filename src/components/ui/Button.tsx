import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

type Variant = "primary" | "secondary" | "ghost";
type Size = "md" | "lg";

const VARIANTS: Record<Variant, string> = {
  // Lime with dark text, never white on lime.
  primary: "bg-accent text-on-accent hover:bg-accent-hover",
  // Netflix's translucent grey "More info".
  secondary: "bg-line/80 text-fg hover:bg-line",
  ghost: "bg-transparent text-fg hover:bg-hover",
};
const SIZES: Record<Size, string> = {
  md: "h-10 px-4 text-sm gap-2 [&_svg]:size-5",
  lg: "h-12 px-6 text-base gap-2.5 [&_svg]:size-6",
};

function classes(variant: Variant, size: Size, extra = ""): string {
  return `inline-flex items-center justify-center rounded-md font-semibold transition-colors duration-200 disabled:opacity-50 ${VARIANTS[variant]} ${SIZES[size]} ${extra}`;
}

interface Common {
  variant?: Variant;
  size?: Size;
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function Button({
  variant = "primary",
  size = "md",
  icon,
  children,
  className,
  ...rest
}: Common & Omit<ComponentProps<"button">, "children">) {
  return (
    <button type="button" className={classes(variant, size, className)} {...rest}>
      {icon}
      {children}
    </button>
  );
}

export function ButtonLink({
  variant = "primary",
  size = "md",
  icon,
  children,
  className,
  ...rest
}: Common & Omit<ComponentProps<typeof Link>, "children">) {
  return (
    <Link className={classes(variant, size, className)} {...rest}>
      {icon}
      {children}
    </Link>
  );
}

/** Classes for a round icon control; use on a <Link> when the action navigates. */
export function circleClass(primary = false): string {
  return `grid size-9 shrink-0 place-items-center rounded-full border-2 transition-colors duration-200 [&_svg]:size-4 ${
    primary
      ? "border-accent bg-accent text-on-accent hover:bg-accent-hover"
      : "border-muted bg-elevated/80 text-fg hover:border-fg"
  }`;
}

/** Round icon button used in card previews (+ My List, thumbs-up). */
export function CircleButton({
  label,
  primary = false,
  children,
  className = "",
  ...rest
}: { label: string; primary?: boolean; children: ReactNode } & Omit<
  ComponentProps<"button">,
  "children"
>) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={`${circleClass(primary)} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}
