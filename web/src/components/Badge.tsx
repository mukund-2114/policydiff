import { type ReactNode } from "react";

// A small label with a soft fill, used for short facts such as "Set" or "Costs more". The tone says
// what kind of fact it is: ok (green), warn (amber), accent (blue) or neutral (grey).

const TONES = {
  neutral: "border-border bg-surface-2 text-muted",
  ok: "border-transparent bg-ok/15 text-ok",
  warn: "border-transparent bg-warn/15 text-warn",
  accent: "border-transparent bg-accent-soft text-accent",
} as const;

export function Badge({
  tone = "neutral",
  title,
  children,
}: {
  tone?: keyof typeof TONES;
  title?: string;
  children: ReactNode;
}) {
  return (
    <span
      title={title}
      className={`inline-flex h-5 shrink-0 items-center rounded-ctl border px-2 text-xs font-medium ${TONES[tone]}`}
    >
      {children}
    </span>
  );
}
