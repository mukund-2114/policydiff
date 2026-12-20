import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type Finding, type FindingSide } from "../api";
import { motion } from "motion/react";
import { toast } from "sonner";
import { Icon } from "../components/Icon";
import { EASE, FadeSwap } from "../components/Motion";
import { EmptyState, PageHeader } from "../components/Page";
import { PageGuide } from "../components/PageGuide";
import { PdfClause } from "../components/PdfClause";
import { WhyPair } from "../components/WhyPair";
import { button, field, fieldBase, page, panel, primary } from "../ui";

// The review queue. Status tabs and filters on top, the list on the left, the finding you pick on
// the right. Keys: j and k move, c confirms, d dismisses, r marks resolved, o reopens. They are
// ignored while you type in a box, so writing a reason does not dismiss anything.
// Under each quote is the PDF page the clause is on, with the clause marked.

const TYPE = {
  numeric_mismatch: "Numbers differ",
  obligation_conflict: "Obligations conflict",
  scope_overlap: "Scope overlap",
  definition_mismatch: "Definitions differ",
  outdated_reference: "Outdated reference",
} as Record<string, string>;

// Findings below this confidence are hidden until you lower it. The eval in evals/judge_eval.py
// prints precision and recall at each cut-off; DEFAULT_MIN is the one chosen from it.
const DEFAULT_MIN = 0.9;
const MIN_OPTIONS = [0, 0.7, 0.8, 0.9];

const STATUS = ["open", "confirmed", "dismissed", "resolved"];

// key -> the status it sets
const KEYS: Record<string, string> = { c: "confirmed", d: "dismissed", r: "resolved", o: "open" };

// The notice shown after each decision.
const DONE: Record<string, string> = {
  confirmed: "Finding confirmed",
  dismissed: "Finding dismissed",
  resolved: "Finding marked resolved",
  open: "Finding reopened",
};

// Colour for meaning only (guide): amber open, red confirmed conflict, grey dismissed, green resolved.
const STATUS_STYLE: Record<string, string> = {
  open: "bg-warn/15 text-warn",
  confirmed: "bg-danger/10 text-danger",
  dismissed: "bg-surface-2 text-muted ring-1 ring-border",
  resolved: "bg-ok/15 text-ok",
};

function Kbd({ children }: { children: string }) {
  return (
    <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded border border-border-strong bg-surface px-1 font-mono text-xs font-normal text-muted shadow-xs">
      {children}
    </kbd>
  );
}

// Confidence as a short bar: green at 90% and above, amber below.
function ConfidenceBar({ value }: { value: number }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-2">
      <span className="h-1.5 w-12 overflow-hidden rounded-full bg-surface-2 ring-1 ring-border">
        <span
          className={`block h-full ${value >= 0.9 ? "bg-ok" : "bg-warn"}`}
          style={{ width: `${Math.round(value * 100)}%` }}
        />
      </span>
      <span className="font-mono text-xs tabular text-muted">{(value * 100).toFixed(0)}%</span>
    </span>
  );
}

function StatusPill({ status }: { status: string }) {
  return (
    <span className={`rounded-full px-2 py-0.5 text-xs font-medium capitalize ${STATUS_STYLE[status] ?? ""}`}>
      {status}
    </span>
  );
}

function Side({ label, side, quote }: { label: string; side: FindingSide; quote: string }) {
  return (
    <div className="min-w-0 overflow-hidden rounded-card border border-border">
      <div className="flex items-start gap-2 border-b border-border bg-surface-2/60 px-3 py-2">
        <span className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded bg-accent-soft font-mono text-xs font-semibold text-accent">
          {label}
        </span>
        <div className="min-w-0">
          <p className="truncate font-medium">
            {side.title} <span className="font-mono text-xs text-muted">v{side.version_label}</span>
          </p>
          <p className="truncate text-xs text-muted">
            {side.heading_path}
            {side.page ? `, page ${side.page}` : ""}
          </p>
        </div>
      </div>
      <div className="space-y-3 p-3">
        <blockquote className="rounded-ctl border border-accent/30 bg-accent-soft/40 px-3 py-2 font-mono text-sm leading-relaxed">
          {quote}
        </blockquote>
        <PdfClause side={side} />
      </div>
    </div>
  );
}

function Detail({ f, onDecide, busy }: { f: Finding; onDecide: (status: string, note: string) => void; busy: boolean }) {
  const [note, setNote] = useState("");
  const [large, setLarge] = useState(false); // one page per row, so the text is readable
  useEffect(() => setNote(f.resolution_note ?? ""), [f.id, f.resolution_note]);
  return (
    <article className={`${panel} min-w-0`}>
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-border px-4 py-3">
        <h2 className="text-base font-semibold">{TYPE[f.type] ?? f.type}</h2>
        <StatusPill status={f.status} />
        <ConfidenceBar value={f.confidence} />
        {f.owner && <span className="text-xs text-muted">Owner: {f.owner}</span>}
        <button className={`${button} ml-auto h-8`} onClick={() => setLarge(!large)}>
          <Icon name={large ? "compare" : "layers"} />
          {large ? "Side by side" : "Enlarge pages"}
        </button>
      </header>

      <div className="space-y-4 p-4">
        <p className="text-sm leading-relaxed">{f.explanation}</p>
        <div className={`grid gap-3 ${large ? "" : "xl:grid-cols-2"}`}>
          <Side label="A" side={f.a} quote={f.quote_a} />
          <Side label="B" side={f.b} quote={f.quote_b} />
        </div>
        <WhyPair f={f} />
      </div>

      <footer className="space-y-3 rounded-b-card border-t border-border bg-surface-2/60 px-4 py-3">
        <input
          className={field}
          placeholder="Reason or note (optional)"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        <div className="flex flex-wrap gap-2">
          <button className={primary} disabled={busy} onClick={() => onDecide("confirmed", note)}>
            Confirm <Kbd>c</Kbd>
          </button>
          <button className={button} disabled={busy} onClick={() => onDecide("dismissed", note)}>
            Dismiss <Kbd>d</Kbd>
          </button>
          <button className={button} disabled={busy} onClick={() => onDecide("resolved", note)}>
            Mark resolved <Kbd>r</Kbd>
          </button>
          <button className={button} disabled={busy || f.status === "open"} onClick={() => onDecide("open", note)}>
            Reopen <Kbd>o</Kbd>
          </button>
        </div>
      </footer>
    </article>
  );
}

export function Findings() {
  const qc = useQueryClient();
  const [status, setStatus] = useState("open");
  const [type, setType] = useState("");
  const [min, setMin] = useState(DEFAULT_MIN);
  const [index, setIndex] = useState(0);

  const findings = useQuery({ queryKey: ["findings"], queryFn: api.findings });
  const all = findings.data ?? [];
  const matching = all.filter((f) => (!status || f.status === status) && (!type || f.type === type));
  const rows = matching.filter((f) => f.confidence >= min);
  const current: Finding | undefined = rows[Math.min(index, rows.length - 1)];

  const decide = useMutation({
    mutationFn: (v: { id: string; status: string; note: string }) =>
      api.updateFinding(v.id, { status: v.status, resolution_note: v.note || null }),
    onSuccess: (_, v) => {
      qc.invalidateQueries({ queryKey: ["findings"] });
      toast.success(DONE[v.status] ?? "Saved");
    },
    onError: (e) => toast.error((e as Error).message),
  });
  const act = (f: Finding, next: string, note = "") => decide.mutate({ id: f.id, status: next, note });

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement;
      if (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT") return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "j") setIndex((i) => Math.min(i + 1, rows.length - 1));
      else if (e.key === "k") setIndex((i) => Math.max(i - 1, 0));
      else if (KEYS[e.key] && current && !decide.isPending) act(current, KEYS[e.key]);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // How many findings each status tab holds, at the chosen confidence and type.
  const count = (st: string) =>
    all.filter((f) => f.status === st && f.confidence >= min && (!type || f.type === type)).length;
  const csv = `/api/findings.csv?min_confidence=${min}${status ? `&status=${status}` : ""}${type ? `&type=${type}` : ""}`;

  return (
    <div className={`${page} max-w-7xl`}>
      <PageHeader
        title="Findings"
        description={
          <span className="inline-flex flex-wrap items-center gap-2">
            Places where two policies disagree. Keys: <Kbd>j</Kbd> <Kbd>k</Kbd> move, <Kbd>c</Kbd> confirm,{" "}
            <Kbd>d</Kbd> dismiss.
          </span>
        }
        actions={
          <a className={button} href={csv}>
            Export CSV
          </a>
        }
      />

      <PageGuide
        id="findings"
        purpose="A scan lists every pair of clauses that may contradict each other. You decide which are real."
        steps={[
          "Pick a finding on the left. Both quotes show on the right.",
          "Confirm it if the policies really disagree, dismiss it if not.",
          "Export the confirmed ones as a CSV for the policy owners.",
        ]}
      />
      <div className="flex flex-wrap items-center gap-3">
        <div role="tablist" aria-label="Status" className="flex flex-wrap gap-1 rounded-ctl border border-border bg-surface-2 p-1">
          {["", ...STATUS].map((st) => (
            <button
              key={st || "all"}
              role="tab"
              aria-selected={status === st}
              onClick={() => {
                setStatus(st);
                setIndex(0);
              }}
              className={`inline-flex h-7 items-center gap-2 rounded-sm px-3 font-medium capitalize transition-colors ${
                status === st ? "bg-surface text-text shadow-xs ring-1 ring-border" : "text-muted hover:text-text"
              }`}
            >
              {st || "All"}
              {st && <span className="font-mono text-xs tabular text-subtle">{count(st)}</span>}
            </button>
          ))}
        </div>
        <select
          className={`${fieldBase} w-52`}
          aria-label="Type"
          value={type}
          onChange={(e) => {
            setType(e.target.value);
            setIndex(0);
          }}
        >
          <option value="">All types</option>
          {Object.entries(TYPE).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <select
          className={`${fieldBase} w-60`}
          aria-label="Confidence"
          value={min}
          onChange={(e) => {
            setMin(Number(e.target.value));
            setIndex(0);
          }}
        >
          {MIN_OPTIONS.map((m) => (
            <option key={m} value={m}>
              {m === 0 ? "Any confidence" : `Confidence ${m * 100}% or more`}
            </option>
          ))}
        </select>
        <p className="ml-auto text-xs text-muted">
          {rows.length} shown
          {matching.length > rows.length ? `, ${matching.length - rows.length} below the cut-off` : ""}
        </p>
      </div>

      {decide.isError && (
        <p role="alert" className="text-danger">
          {(decide.error as Error).message}
        </p>
      )}

      {findings.isSuccess && rows.length === 0 ? (
        <div className={panel}>
          {all.length === 0 ? (
            <EmptyState
              icon="scan"
              title="No findings yet"
              description="Open a document and press Scan for conflicts."
              action={
                <a className={primary} href="#/documents">
                  Go to documents
                </a>
              }
            />
          ) : (
            <EmptyState
              title="Nothing matches these filters"
              description="Choose All to see decided findings, or Any confidence to see weaker ones."
            />
          )}
        </div>
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-[20rem_1fr]">
          <ol className={`${panel} max-h-[75vh] divide-y divide-border overflow-y-auto lg:sticky lg:top-6`}>
            {rows.map((f, i) => (
              <li key={f.id}>
                <button
                  className={`relative block w-full px-3 py-3 text-left transition-colors ${
                    f === current ? "" : "hover:bg-surface-2/60"
                  }`}
                  onClick={() => setIndex(i)}
                >
                  {/* The highlight slides down the list to the chosen finding. */}
                  {f === current && (
                    <motion.span
                      layoutId="finding-active"
                      className="absolute inset-0 rounded-ctl border border-accent/40 bg-accent-soft/50"
                      transition={{ duration: 0.25, ease: EASE }}
                    />
                  )}
                  <span className="relative flex items-center justify-between gap-2">
                    <span className="truncate font-medium">{TYPE[f.type] ?? f.type}</span>
                    <ConfidenceBar value={f.confidence} />
                  </span>
                  <span className="relative mt-0.5 block truncate text-xs text-muted">
                    {f.a.title} <span className="text-subtle">vs</span> {f.b.title}
                  </span>
                </button>
              </li>
            ))}
          </ol>
          {current && (
            <FadeSwap id={current.id} className="min-w-0">
              <Detail f={current} busy={decide.isPending} onDecide={(s, n) => act(current, s, n)} />
            </FadeSwap>
          )}
        </div>
      )}
    </div>
  );
}
