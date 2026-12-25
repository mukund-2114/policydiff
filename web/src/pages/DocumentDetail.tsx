import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { api, type Chunk, type ParsedPage, type Scan, type Stage, type User } from "../api";
import { go } from "../router";
import { Badge } from "../components/Badge";
import { Card, EmptyState, PageHeader, Skeleton, StatTile, StatusDot } from "../components/Page";
import { PipelineStepper, stageLabel } from "../components/PipelineStepper";
import { Tabs } from "../components/Tabs";
import { button, formatDuration, primary, td, th } from "../ui";

// One document: its PDF on the left, and on the right what the app did with it.
// Top to bottom: header, the processing steps, the conflict scan, then three tabs
// (Steps, Clauses, Page text) that show the work behind each step.

const WORKING = ["queued", "parsing", "parsed", "chunking", "chunked", "embedding"];
const SCAN_ACTIVE = ["queued", "running"];
type Tab = "steps" | "chunks" | "parsed";

// A labelled box inside a clause card, for the summary and the facts the app pulled out of it.
function Extra({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="rounded-lg bg-surface-2 px-3 py-2">
      <p className="caption-4 text-muted">{label}</p>
      <div className="mt-1">{children}</div>
    </div>
  );
}

function StageRow({ s }: { s: Stage }) {
  return (
    <li className="space-y-2 border-b border-border px-4 py-3 last:border-0">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <span className="font-medium">{stageLabel(s.stage)}</span>
        <span className={s.status === "failed" ? "text-danger" : "text-muted"}>
          <StatusDot status={s.status} />
        </span>
        <span className="ml-auto font-mono text-xs text-muted">{formatDuration(s.duration_ms)}</span>
      </div>
      {s.detail && (
        <dl className="grid grid-cols-[minmax(0,8rem)_1fr] gap-x-3 gap-y-0.5 font-mono text-xs">
          {Object.entries(s.detail).map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-muted">{k.replace(/_/g, " ")}</dt>
              <dd className="break-words">{String(v)}</dd>
            </div>
          ))}
        </dl>
      )}
      {s.error && <p className="font-mono text-xs text-danger">{s.error}</p>}
    </li>
  );
}

function StepsView({ id }: { id: string }) {
  const qc = useQueryClient();
  const again = (fn: (id: string) => Promise<unknown>) => ({
    mutationFn: () => fn(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["version", id] });
      qc.invalidateQueries({ queryKey: ["chunks", id] });
    },
  });
  const reparse = useMutation(again(api.reparse));
  const reembed = useMutation(again(api.reembed));
  const v = useQuery({ queryKey: ["version", id], queryFn: () => api.version(id) });
  if (!v.data) return <Skeleton className="h-64" />;
  const error = reparse.error ?? reembed.error;
  return (
    <Card
      title="Processing log"
      description="Every step this document went through, with timings."
      icon="checklist"
      tint="indigo"
      flush
      actions={
        <>
          <button className={button} disabled={reparse.isPending} onClick={() => reparse.mutate()}>
            Read again
          </button>
          <button className={button} disabled={reembed.isPending} onClick={() => reembed.mutate()}>
            Index again
          </button>
        </>
      }
    >
      {error && <p className="border-b border-border px-4 py-3 text-danger">{(error as Error).message}</p>}
      <ol>
        <li className="flex flex-wrap items-baseline gap-x-3 border-b border-border px-4 py-3">
          <span className="font-medium">Upload</span>
          <span className="text-muted">
            <StatusDot status="done" />
          </span>
          <span className="ml-auto text-xs text-muted">File stored, duplicate check passed</span>
        </li>
        {v.data.stages.map((s) => (
          <StageRow key={s.started_at} s={s} />
        ))}
      </ol>
    </Card>
  );
}

function ClauseCard({ c }: { c: Chunk }) {
  return (
    <li className="rounded-card border border-border bg-surface px-4 py-3 shadow-xs">
      <div className="flex flex-wrap items-center gap-2">
        <Badge>Clause {c.position + 1}</Badge>
        {c.page !== null && <Badge>Page {c.page}</Badge>}
        {c.kind !== "text" && <Badge tone="accent">{c.kind === "table" ? "Table" : "Picture"}</Badge>}
        <span className="ml-auto">
          {c.embedding_model ? <Badge tone="ok">Searchable</Badge> : <Badge tone="warn">Not indexed yet</Badge>}
        </span>
      </div>
      {c.heading_path && <p className="mt-2 title-4">{c.heading_path}</p>}
      {c.context_header && (
        <p className="mt-1 text-xs text-muted" title="Added in front of the text so search knows where it comes from">
          {c.context_header}
        </p>
      )}
      <p className="mt-2 whitespace-pre-wrap">{c.text}</p>
      {(c.summary || (c.facts && c.facts.items.length > 0)) && (
        <div className="mt-3 space-y-2">
          {c.summary && <Extra label="Summary used for search">{c.summary}</Extra>}
          {c.facts && c.facts.items.length > 0 && (
            <Extra label="Facts the judge compares">
              <ul className="flex flex-wrap gap-2">
                {c.facts.items.map((f, i) => (
                  <li key={i} className="rounded-sm border border-border bg-surface px-2 font-mono text-xs leading-6">
                    {f.subject}: {f.value}
                  </li>
                ))}
              </ul>
            </Extra>
          )}
        </div>
      )}
    </li>
  );
}

function ClausesView({ id }: { id: string }) {
  const qc = useQueryClient();
  const chunks = useQuery({ queryKey: ["chunks", id], queryFn: () => api.chunks(id) });
  const rechunk = useMutation({
    mutationFn: () => api.rechunk(id),
    onSuccess: () => {
      // The job runs in the worker, so check again shortly instead of waiting for a page reload.
      for (const ms of [1500, 4000]) {
        setTimeout(() => {
          qc.invalidateQueries({ queryKey: ["chunks", id] });
          qc.invalidateQueries({ queryKey: ["version", id] });
        }, ms);
      }
    },
  });
  if (!chunks.data)
    return (
      <div className="space-y-3">
        <Skeleton className="h-16" />
        <Skeleton className="h-32" />
        <Skeleton className="h-32" />
      </div>
    );
  return (
    <div className="space-y-3">
      <Card
        title={`${chunks.data.length} clauses`}
        description="The pieces the app searches and compares. Each starts with a short context line."
        icon="layers"
        tint="teal"
        actions={
          <button className={button} disabled={rechunk.isPending} onClick={() => rechunk.mutate()}>
            Cut again
          </button>
        }
        flush
      >
        {rechunk.isError && <p className="px-4 py-3 text-danger">{(rechunk.error as Error).message}</p>}
        {chunks.data.length === 0 && (
          <EmptyState title="No clauses yet" description="They appear once the document has been read." />
        )}
      </Card>
      <ol className="space-y-3">
        {chunks.data.map((c) => (
          <ClauseCard key={c.position} c={c} />
        ))}
      </ol>
    </div>
  );
}

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function PageCard({ p }: { p: ParsedPage }) {
  return (
    <Card
      title={`Page ${p.number}`}
      description={[count(p.blocks.length, "text block"), count(p.tables.length, "table"), count(p.images, "picture")].join(", ")}
      flush
    >
      <div className="overflow-x-auto">
        <table className="w-full border-collapse">
          <thead>
            <tr>
              <th className={`${th} w-16`}>Size</th>
              <th className={`${th} w-16`}>Bold</th>
              <th className={th}>Text</th>
            </tr>
          </thead>
          <tbody>
            {p.blocks.map((b, i) => (
              <tr key={i} className="border-t border-border">
                <td className={`${td} font-mono text-xs`}>{b.size}</td>
                <td className={`${td} text-xs`}>{b.bold ? <Badge>Bold</Badge> : null}</td>
                <td className={`${td} whitespace-pre-wrap`}>{b.text}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {p.tables.map((t, i) => (
        <div key={i} className="overflow-x-auto border-t border-border px-4 py-3">
          <p className="mb-2 caption-4 text-muted">Table found on this page</p>
          <table className="border-collapse">
            <tbody>
              {t.rows.map((row, r) => (
                <tr key={r}>
                  {row.map((cell, c) => (
                    <td key={c} className="border border-border px-3 py-1 font-mono text-xs">
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
      {p.images > 0 && (
        <p className="border-t border-border px-4 py-3 text-muted">
          {p.images === 1 ? "One picture" : `${p.images} pictures`} on this page. Numbers inside a picture are read
          by the image model in a later step.
        </p>
      )}
    </Card>
  );
}

function PageTextView({ id }: { id: string }) {
  const parsed = useQuery({ queryKey: ["parsed", id], queryFn: () => api.parsed(id), retry: false });
  if (parsed.isError)
    return (
      <Card>
        <EmptyState title="Nothing read yet" description="The page text shows up once the document has been read." />
      </Card>
    );
  if (!parsed.data) return <Skeleton className="h-64" />;
  return (
    <div className="space-y-3">
      <p className="text-muted">What the reader saw on each page. Size and bold tell a heading from a clause.</p>
      {parsed.data.pages.map((p) => (
        <PageCard key={p.number} p={p} />
      ))}
    </div>
  );
}

// The scan has no total number of pairs up front, so the bar counts clauses instead.
function ScanProgress({ scan }: { scan?: Scan }) {
  const p = scan?.progress;
  const pct = p ? Math.round(((p.clause - 1) / p.of) * 100) : 0;
  return (
    <div role="status" className="space-y-2">
      <div className="h-2 overflow-hidden rounded-full bg-surface-2">
        <div
          className={`h-full rounded-full bg-accent transition-transform duration-500 ${p ? "" : "animate-pulse"}`}
          style={{ width: "100%", transform: `translateX(${(p ? pct : 8) - 100}%)` }}
        />
      </div>
      <p className="text-muted">
        {p ? `Checking clause ${p.clause} of ${p.of}. ${scan?.judge_calls ?? 0} pairs judged so far.` : "Starting the scan."}
      </p>
    </div>
  );
}

// Starts a conflict scan of this document and shows how the latest one went.
function ScanCard({ id, ready, canScan }: { id: string; ready: boolean; canScan: boolean }) {
  const qc = useQueryClient();
  const scans = useQuery({
    queryKey: ["scans", id],
    queryFn: () => api.scans(id),
    refetchInterval: (q) => (q.state.data?.some((s: Scan) => SCAN_ACTIVE.includes(s.status)) ? 3000 : false),
  });
  const start = useMutation({
    mutationFn: () => api.startScan(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["scans", id] }),
  });
  const latest = scans.data?.[0];
  const running = (latest ? SCAN_ACTIVE.includes(latest.status) : false) || start.isPending;
  const s = latest?.stats;

  return (
    <Card
      title="Conflict scan"
      description="Checks each clause against your other policies."
      icon="scan"
      tint="fuchsia"
      actions={
        <>
          {latest?.status === "done" && (
            <a className={button} href="#/findings">
              See findings
            </a>
          )}
          {canScan && (
            <button className={primary} disabled={!ready || running} onClick={() => start.mutate()}>
              {running ? "Scanning" : latest ? "Scan again" : "Scan for conflicts"}
            </button>
          )}
        </>
      }
    >
      {start.isError && <p className="mb-3 text-danger">{(start.error as Error).message}</p>}
      {running ? (
        <ScanProgress scan={latest && SCAN_ACTIVE.includes(latest.status) ? latest : undefined} />
      ) : !latest ? (
        <p className="text-muted">{ready ? "Not scanned yet." : "You can scan once every step above is done."}</p>
      ) : (
        <div className="space-y-3">
          {s && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <StatTile label="Clauses checked" value={s.clauses} />
              <StatTile label="Pairs judged" value={s.judged} hint={s.cached ? `${s.cached} reused` : undefined} />
              <StatTile label="Findings" value={s.findings} accent={s.findings > 0 ? "warn" : "ok"} />
              <StatTile label="Last scan" value={latest.status === "done" ? "Done" : "Failed"} accent={latest.status === "done" ? "ok" : "danger"} />
            </div>
          )}
          {s && s.unverified > 0 && (
            <p className="text-muted">{s.unverified} dropped because the quote was not in the text.</p>
          )}
          {s && s.failed > 0 && <p className="text-danger">{s.failed} pairs could not be judged.</p>}
          {latest.error && <p className="text-danger">{latest.error}</p>}
        </div>
      )}
    </Card>
  );
}

function useShowPdf() {
  // Hiding the PDF gives the tabs the full width. The choice is remembered between visits.
  const [show, setShow] = useState(() => {
    try {
      return localStorage.getItem("showPdf") !== "no";
    } catch {
      return true;
    }
  });
  const toggle = () => {
    setShow(!show);
    try {
      localStorage.setItem("showPdf", show ? "no" : "yes");
    } catch {
      /* the page still works when storage is blocked */
    }
  };
  return [show, toggle] as const;
}

export function DocumentDetail({ id, user }: { id: string; user: User }) {
  const qc = useQueryClient();
  const remove = useMutation({
    mutationFn: () => api.remove(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["documents"] });
      go("#/documents");
    },
  });
  const [tab, setTab] = useState<Tab>("steps");
  const [showPdf, togglePdf] = useShowPdf();
  // Polled while work is going on, so the steps move by themselves. The Steps tab shares this query.
  const v = useQuery({
    queryKey: ["version", id],
    queryFn: () => api.version(id),
    refetchInterval: (q) => (q.state.data && WORKING.includes(q.state.data.status) ? 1000 : false),
  });

  const shell = "mx-auto w-full max-w-[1600px] space-y-6 px-4 py-6 sm:px-6 lg:px-8";
  if (v.isError)
    return (
      <div className={shell}>
        <Card>
          <EmptyState
            title="Document not found"
            description="It may have been deleted."
            action={
              <a className={button} href="#/documents">
                Back to documents
              </a>
            }
          />
        </Card>
      </div>
    );
  if (!v.data)
    return (
      <div className={shell}>
        <Skeleton className="h-16" />
        <Skeleton className="h-28" />
        <Skeleton className="h-96" />
      </div>
    );
  const d = v.data;
  const facts = [
    d.collection,
    `version ${d.version_label}`,
    d.effective_from && `effective ${d.effective_from}`,
    d.owner_team,
  ].filter(Boolean);

  return (
    <div className={shell}>
      <PageHeader
        eyebrow={
          <a className="hover:text-accent" href="#/documents">
            Documents
          </a>
        }
        title={
          <span className="inline-flex flex-wrap items-center gap-2">
            {d.title}
            {d.status === "superseded" && (
              <Badge title={d.effective_to ? `Replaced on ${d.effective_to}` : undefined}>Replaced</Badge>
            )}
          </span>
        }
        description={facts.join(" · ")}
        actions={
          <>
            {/* Wrapped, because the button class sets inline-flex, which would beat "hidden". */}
            <span className="hidden lg:contents">
              <button className={button} onClick={togglePdf} aria-pressed={!showPdf}>
                {showPdf ? "Hide PDF" : "Show PDF"}
              </button>
            </span>
            <a className={button} href={`#/compare?a=${d.id}`}>
              Compare
            </a>
            {user.role === "admin" && (
              <button
                className={`${button} text-danger`}
                disabled={remove.isPending}
                onClick={() =>
                  window.confirm(`Delete ${d.title} v${d.version_label}? This removes its file, clauses and findings.`) &&
                  remove.mutate()
                }
              >
                Delete
              </button>
            )}
          </>
        }
      />
      {remove.isError && <p className="text-danger">{(remove.error as Error).message}</p>}

      <Card title="Processing" description="What the app does to a document before it can be scanned." icon="checklist" tint="sky">
        <PipelineStepper v={d} onOpenTab={setTab} />
      </Card>

      <ScanCard id={id} ready={d.status === "ready"} canScan={user.role === "admin" || user.role === "reviewer"} />

      <div className={`grid gap-6 ${showPdf ? "lg:grid-cols-2" : ""}`}>
        {showPdf && (
          // On a phone the PDF opens in its own tab instead (the link below), because an embedded PDF
          // is hard to read on a small screen.
          <iframe
            title={d.title}
            src={api.fileUrl(d.id)}
            className="hidden h-[calc(100vh-6rem)] w-full rounded-card border border-border bg-surface lg:sticky lg:top-6 lg:block"
          />
        )}
        <a className={`${button} lg:hidden`} href={api.fileUrl(d.id)} target="_blank" rel="noreferrer">
          Open the PDF
        </a>
        <div className="min-w-0 space-y-3">
          <div className="border-b border-border">
            <Tabs
              label="Document details"
              active={tab}
              onChange={(t) => setTab(t as Tab)}
              tabs={[
                { id: "steps", label: "Steps", icon: "checklist", tint: "indigo" },
                { id: "chunks", label: "Clauses", icon: "layers", tint: "teal" },
                { id: "parsed", label: "Page text", icon: "documents", tint: "slate" },
              ]}
            />
          </div>
          {tab === "steps" && <StepsView id={id} />}
          {tab === "chunks" && <ClausesView id={id} />}
          {tab === "parsed" && <PageTextView id={id} />}
        </div>
      </div>
    </div>
  );
}
