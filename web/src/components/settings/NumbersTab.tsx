import { useState } from "react";
import { type PipelineParam } from "../../api";
import { button, field, panel } from "../../ui";
import { Badge } from "../Badge";
import { Icon, type IconName } from "../Icon";
import { SectionHeader } from "../SectionHeader";
import { sectionFor } from "./sections";

// One tab of search and ranking numbers (Search, Ranking, Multi-query or Chunking). The rows come
// from what the api sends, so a number added on the server shows up here without a change to this
// file. Each row is one line: name, default and range, the input, and a one-line hint. The long
// text (what happens when the number goes up or down, and what it costs) sits behind a Details
// button, so the page stays short. A number that is saved at another value than the one typed shows
// a blue bar on the left, and a number that differs from its default gets a Reset link.

export type PipelineValues = Record<string, number | string>;

// A number moved in the direction that costs more is flagged, so the cost is seen before saving.
function costsMore(p: PipelineParam, value: number | string) {
  if (p.cost === null) return false;
  if (p.options) return value !== p.default;
  return p.cost_up ? value > p.default : value < p.default;
}

function firstSentence(text: string) {
  const i = text.indexOf(". ");
  return i === -1 ? text : text.slice(0, i + 1);
}

// One labelled box inside an open Details panel. Each kind has its own colour and icon, so the
// four parts (raise, lower, cost, when it applies) can be told apart at a glance.
const DETAIL: Record<string, { icon: IconName; chip: string; box: string }> = {
  up: { icon: "up", chip: "bg-tone-sky-soft text-tone-sky", box: "border-border bg-surface" },
  down: { icon: "down", chip: "bg-tone-violet-soft text-tone-violet", box: "border-border bg-surface" },
  cost: { icon: "coins", chip: "bg-warn/15 text-warn", box: "border-warn/30 bg-surface" },
  when: { icon: "info", chip: "bg-surface-2 text-muted", box: "border-border bg-surface" },
};

function Detail({ kind, title, children, wide }: { kind: string; title: string; children: string; wide?: boolean }) {
  const d = DETAIL[kind];
  return (
    <div className={`rounded-ctl border p-3 ${d.box} ${wide ? "md:col-span-2" : ""}`}>
      <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${d.chip}`}>
        <Icon name={d.icon} size={12} />
        {title}
      </span>
      <p className="mt-2 text-sm leading-relaxed text-text">{children}</p>
    </div>
  );
}

function Row({
  p,
  value,
  saved,
  open,
  onToggle,
  onChange,
}: {
  p: PipelineParam;
  value: number | string;
  saved: number | string;
  open: boolean;
  onToggle: () => void;
  onChange: (value: number | string) => void;
}) {
  const atDefault = value === p.default;
  const outOfRange = !p.options && (Number(value) < p.low || Number(value) > p.high);
  const pricey = costsMore(p, value);
  const id = `param-${p.key}`;

  return (
    <div className={`border-t border-border first:border-t-0 ${value !== saved ? "bg-accent-soft/40" : ""}`}>
      <div className="grid items-center gap-x-4 gap-y-1 px-4 py-2 md:grid-cols-[minmax(14rem,20rem)_11rem_minmax(0,1fr)_auto]">
        <div className="min-w-0">
          <label htmlFor={id} className="font-medium">
            {p.label}
          </label>
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs text-muted">
              default {p.default}
              {!p.options && ` · range ${p.low} to ${p.high}`}
            </span>
            {p.cost && (
              <Badge tone={pricey ? "warn" : "neutral"} title={p.cost}>
                {pricey ? "Costs more" : "Has a cost"}
              </Badge>
            )}
          </div>
        </div>

        <div>
          {p.options ? (
            <div role="group" aria-label={p.label} className="inline-flex overflow-hidden rounded-ctl border border-border">
              {p.options.map((o) => (
                <button
                  key={o}
                  type="button"
                  aria-pressed={value === o}
                  onClick={() => onChange(o)}
                  className={`h-9 px-3 font-medium ${value === o ? "bg-accent text-accent-text" : "bg-surface text-text hover:bg-surface-2"}`}
                >
                  {o}
                </button>
              ))}
            </div>
          ) : (
            <input
              id={id}
              className={`${field} max-w-[7rem] font-mono ${outOfRange ? "border-danger" : ""}`}
              type="number"
              min={p.low}
              max={p.high}
              step={p.step}
              value={value}
              aria-invalid={outOfRange}
              onChange={(e) => onChange(Number(e.target.value))}
            />
          )}
          {outOfRange && <p className="text-xs text-danger">Use {p.low} to {p.high}.</p>}
        </div>

        <p className="hidden min-w-0 truncate text-muted md:block" title={p.options ? undefined : p.more}>
          {p.options ? `${p.options.join(" or ")}. Open Details to compare.` : firstSentence(p.more)}
        </p>

        <div className="flex items-center gap-3 justify-self-end">
          {!atDefault && (
            <button type="button" className="text-accent hover:underline" title={`Set back to ${p.default}`} onClick={() => onChange(p.default)}>
              Reset
            </button>
          )}
          <button
            type="button"
            className={`inline-flex items-center gap-1 rounded-ctl px-2 py-1 font-medium transition-colors ${
              open ? "bg-accent-soft text-accent" : "text-muted hover:bg-surface-2 hover:text-text"
            }`}
            aria-expanded={open}
            aria-controls={`${id}-details`}
            onClick={onToggle}
          >
            Details
            <span className={`transition-transform duration-200 ${open ? "rotate-90" : ""}`}>
              <Icon name="chevron" size={14} />
            </span>
          </button>
        </div>
      </div>

      {open && (
        <div id={`${id}-details`} className="grid gap-3 border-t border-border bg-bg px-4 py-3 md:grid-cols-2">
          <Detail kind="up" title={p.options ? `If ${p.options[0]}` : "If you raise it"}>
            {p.more}
          </Detail>
          <Detail kind="down" title={p.options ? `If ${p.options[1] ?? "the other"}` : "If you lower it"}>
            {p.less}
          </Detail>
          {p.cost && (
            <Detail kind="cost" title={pricey ? "Cost: this choice costs more" : "Cost"} wide>
              {p.cost}
            </Detail>
          )}
          {p.unlock && (
            <Detail kind="when" title="When it applies" wide>
              {p.unlock}
            </Detail>
          )}
        </div>
      )}
    </div>
  );
}

export function NumbersTab({
  group,
  params,
  values,
  saved,
  onChange,
  onResetAll,
  resetting,
  resetError,
}: {
  group: string;
  params: PipelineParam[];
  values: PipelineValues;
  saved: PipelineValues;
  onChange: (key: string, value: number | string) => void;
  onResetAll: () => void;
  resetting: boolean;
  resetError: string | null;
}) {
  const [open, setOpen] = useState<Set<string>>(new Set());
  const head = sectionFor(group);
  const rows = params.filter((p) => p.group === group);
  const allOpen = rows.every((p) => open.has(p.key));
  const toggle = (key: string) =>
    setOpen((o) => {
      const next = new Set(o);
      if (!next.delete(key)) next.add(key);
      return next;
    });

  return (
    <section aria-label={group} className="space-y-3">
      <SectionHeader icon={head.icon} tint={head.tone} title={head.title} description={head.description}>
        <button type="button" className={button} onClick={() => setOpen(allOpen ? new Set() : new Set(rows.map((p) => p.key)))}>
          {allOpen ? "Hide all details" : "Show all details"}
        </button>
        <button type="button" className={button} disabled={resetting} onClick={onResetAll}>
          Reset all numbers
        </button>
      </SectionHeader>
      {resetError && <p className="text-danger">{resetError}</p>}
      <div className={panel}>
        {rows.map((p) => (
          <Row
            key={p.key}
            p={p}
            value={values[p.key] ?? p.value}
            saved={saved[p.key] ?? p.value}
            open={open.has(p.key)}
            onToggle={() => toggle(p.key)}
            onChange={(v) => onChange(p.key, v)}
          />
        ))}
      </div>
    </section>
  );
}
