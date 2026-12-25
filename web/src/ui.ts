// Shared class names, so every page uses the same flat controls. Change a look here and every page
// follows. Focus shows a soft ring in the accent colour; hover changes the fill, never the size.
const focus = "outline-none focus-visible:ring-2 focus-visible:ring-accent/40 focus-visible:ring-offset-1 focus-visible:ring-offset-bg";
// fieldBase has no width, for a control that sets its own (a narrow select); field fills its row.
export const fieldBase =
  "h-9 rounded-ctl border border-border-strong bg-surface px-3 text-text shadow-xs placeholder:text-subtle transition-colors outline-none focus:border-accent focus:ring-2 focus:ring-accent/20 disabled:opacity-60";
export const field = `${fieldBase} w-full`;
export const button = `inline-flex h-9 items-center justify-center gap-2 rounded-ctl border border-border-strong bg-surface px-3 button-sm text-text shadow-xs transition-[background-color,transform] hover:bg-surface-2 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50 ${focus}`;
export const primary = `inline-flex h-9 items-center justify-center gap-2 rounded-ctl bg-accent px-3 button-sm text-accent-text shadow-xs transition-[background-color,transform] hover:bg-accent-hover active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50 ${focus}`;
export const ghost = `inline-flex h-8 items-center justify-center gap-2 rounded-ctl px-3 button-sm text-muted transition-colors hover:bg-surface-2 hover:text-text disabled:opacity-50 ${focus}`;
export const dangerLink = "font-medium text-muted transition-colors hover:text-danger disabled:opacity-50";
// A card: the one container for a block of content. Sections are cards, so they stand apart.
export const panel = "rounded-card border border-border bg-surface shadow-xs";
// The content column every page sits in.
export const page = "mx-auto w-full max-w-6xl space-y-6 px-4 py-6 sm:px-6 lg:px-8 lg:py-8";
// The colour of one section of a page. "text" colours an icon, "tile" is a soft square behind it. The
// class names are written out in full so Tailwind can find them.
export const tone = {
  indigo: { text: "text-tone-indigo", tile: "bg-tone-indigo-soft text-tone-indigo" },
  sky: { text: "text-tone-sky", tile: "bg-tone-sky-soft text-tone-sky" },
  teal: { text: "text-tone-teal", tile: "bg-tone-teal-soft text-tone-teal" },
  violet: { text: "text-tone-violet", tile: "bg-tone-violet-soft text-tone-violet" },
  fuchsia: { text: "text-tone-fuchsia", tile: "bg-tone-fuchsia-soft text-tone-fuchsia" },
  slate: { text: "text-tone-slate", tile: "bg-tone-slate-soft text-tone-slate" },
} as const;
export type Tone = keyof typeof tone;

export const th =
  "h-9 bg-surface-2/60 px-3 text-left text-xs font-medium uppercase tracking-wide text-muted first:pl-4 last:pr-4";
export const td = "px-3 py-3 align-top first:pl-4 last:pr-4";
// A table row that highlights on hover.
export const tr = "border-b border-border last:border-0 transition-colors hover:bg-surface-2/50";

export function formatDuration(ms: number | null) {
  if (ms === null) return "running";
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`;
}

export function versionName(v: { title: string; version_label: string }) {
  return `${v.title} v${v.version_label}`;
}
