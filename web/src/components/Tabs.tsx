import { type KeyboardEvent } from "react";
import { tone, type Tone } from "../ui";
import { Icon, type IconName } from "./Icon";

// A row of tabs. The active tab has a blue underline and dark text. A tab can show an icon in its
// section colour. A tab can carry a count (shown in grey, for
// example how many numbers differ from their default) and a dot (something on it is not saved).
// Left and right arrow keys move between tabs, as screen reader users expect.

export type TabItem = {
  id: string;
  label: string;
  icon?: IconName;
  tint?: Tone;
  count?: number;
  countTitle?: string;
  dot?: boolean;
};

export function Tabs({
  tabs,
  active,
  onChange,
  label,
}: {
  tabs: TabItem[];
  active: string;
  onChange: (id: string) => void;
  label: string;
}) {
  function onKeyDown(e: KeyboardEvent) {
    const i = tabs.findIndex((t) => t.id === active);
    if (e.key === "ArrowRight") onChange(tabs[(i + 1) % tabs.length].id);
    else if (e.key === "ArrowLeft") onChange(tabs[(i - 1 + tabs.length) % tabs.length].id);
    else return;
    e.preventDefault();
  }

  return (
    <div role="tablist" aria-label={label} onKeyDown={onKeyDown} className="-mb-px flex gap-1 overflow-x-auto">
      {tabs.map((t) => {
        const on = t.id === active;
        return (
          <button
            key={t.id}
            role="tab"
            aria-selected={on}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(t.id)}
            className={`inline-flex h-10 shrink-0 items-center gap-2 border-b-2 px-3 font-medium ${
              on ? "border-accent text-text" : "border-transparent text-muted hover:text-text"
            }`}
          >
            {t.icon && (
              <span className={tone[t.tint ?? "slate"].text}>
                <Icon name={t.icon} />
              </span>
            )}
            {t.label}
            {t.count ? (
              <span title={t.countTitle} className="rounded-ctl bg-surface-2 px-2 font-mono text-xs text-muted">
                {t.count}
              </span>
            ) : null}
            {t.dot && <span role="img" aria-label="unsaved changes" className="size-1.5 rounded-full bg-accent" />}
          </button>
        );
      })}
    </div>
  );
}
