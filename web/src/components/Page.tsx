import { type ReactNode } from "react";
import { panel, tone, type Tone } from "../ui";
import { Icon, type IconName } from "./Icon";

// The three building blocks every page uses, so pages look alike and sections stand apart:
// PageHeader at the top, Card around each section, EmptyState when a list has nothing in it.
// Text is kept to one line each; anything longer belongs behind a Details button.

export function PageHeader({
  title,
  description,
  eyebrow,
  actions,
}: {
  title: ReactNode;
  description?: ReactNode;
  eyebrow?: ReactNode; // a small line above the title, such as a breadcrumb
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-end gap-x-6 gap-y-3 border-b border-border pb-6">
      <div className="min-w-0 flex-1 basis-72">
        {eyebrow && <div className="mb-1 text-xs font-medium text-muted">{eyebrow}</div>}
        <h1 className="heading-6">{title}</h1>
        {description && <p className="mt-1 text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function Card({
  title,
  description,
  icon,
  tint = "slate",
  actions,
  children,
  flush = false,
  className = "",
}: {
  title?: ReactNode;
  description?: ReactNode;
  icon?: IconName;
  tint?: Tone;
  actions?: ReactNode;
  children: ReactNode;
  flush?: boolean; // no padding, for a table that runs to the card's edges
  className?: string;
}) {
  return (
    <section className={`${panel} overflow-hidden ${className}`}>
      {title && (
        <div className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-3">
          {icon && (
            <span className={`inline-flex size-8 shrink-0 items-center justify-center rounded-ctl ${tone[tint].tile}`}>
              <Icon name={icon} size={16} />
            </span>
          )}
          {/* basis-56 makes the buttons drop below the title on a phone instead of squeezing it. */}
          <div className="min-w-0 flex-1 basis-56">
            <h2 className="font-semibold">{title}</h2>
            {description && <p className="text-xs text-muted">{description}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className={flush ? "" : "p-4"}>{children}</div>
    </section>
  );
}

export function EmptyState({
  icon = "empty",
  title,
  description,
  action,
}: {
  icon?: IconName;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center px-6 py-12 text-center">
      <span className="mb-3 inline-flex size-10 items-center justify-center rounded-full bg-surface-2 text-muted">
        <Icon name={icon} size={18} />
      </span>
      <p className="font-medium">{title}</p>
      {description && <p className="mt-1 max-w-sm text-muted">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

// A status word with a coloured dot. Colour carries meaning only: red failed, amber working,
// green ready, grey retired.
const STATUS: Record<string, string> = {
  ready: "bg-ok",
  done: "bg-ok",
  failed: "bg-danger",
  superseded: "bg-subtle",
};

export function StatusDot({ status, children }: { status: string; children?: ReactNode }) {
  const colour = STATUS[status] ?? "bg-warn animate-pulse";
  return (
    <span className="inline-flex items-center gap-2">
      <span className={`size-1.5 shrink-0 rounded-full ${colour}`} aria-hidden="true" />
      <span>{children ?? status}</span>
    </span>
  );
}

// A number with a label, in a row of tiles at the top of a page. Numbers over adjectives.
export function StatTile({
  label,
  value,
  hint,
  accent,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  accent?: "ok" | "warn" | "danger";
}) {
  const colour = accent === "ok" ? "text-ok" : accent === "warn" ? "text-warn" : accent === "danger" ? "text-danger" : "text-text";
  return (
    <div className={`${panel} px-4 py-3`}>
      <p className="text-xs font-medium text-muted">{label}</p>
      <p className={`mt-1 font-mono text-2xl font-semibold tabular ${colour}`}>{value}</p>
      {hint && <p className="mt-0.5 text-xs text-subtle">{hint}</p>}
    </div>
  );
}

// A grey placeholder in the shape of content that is still loading, so the page keeps its layout
// instead of jumping when the data arrives (the design skill asks for these instead of spinners).
export function Skeleton({ className = "h-24" }: { className?: string }) {
  return <div className={`animate-pulse rounded-card bg-surface-2 ${className}`} aria-hidden="true" />;
}
