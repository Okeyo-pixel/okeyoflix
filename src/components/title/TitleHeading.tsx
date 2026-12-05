"use client";

import type { ReactNode } from "react";
import { useModalLabelId } from "./TitleModal";

/** The title's heading: h1 on the page, h2 in the modal (where it also labels the dialog). */
export function TitleHeading({
  level,
  className,
  children,
}: {
  level: 1 | 2;
  className: string;
  children: ReactNode;
}) {
  const id = useModalLabelId();
  const Tag = level === 1 ? "h1" : "h2";
  return (
    <Tag id={id} className={className}>
      {children}
    </Tag>
  );
}
