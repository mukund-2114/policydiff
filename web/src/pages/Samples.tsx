import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { api, type SamplePolicy } from "../api";
import { Icon } from "../components/Icon";
import { Card, PageHeader } from "../components/Page";
import { go } from "../router";
import { button, page, primary, td, th, tr } from "../ui";

// Sample policies from Northwind Air, a made-up airline, with conflicts planted on purpose.
// The page leads with the quick demo: three policies about spending money that share 7 planted
// conflicts (D72). The full set of 15 sits below, closed, for anyone who wants the whole test.

export function Samples() {
  const qc = useQueryClient();
  const [selected, setSelected] = useState<string[]>([]);
  const [showAll, setShowAll] = useState(false);
  const policies = useQuery({ queryKey: ["sample-policies"], queryFn: api.samplePolicies });
  const key = useQuery({ queryKey: ["answer-key"], queryFn: api.answerKey });
  const load = useMutation({
    mutationFn: api.loadSamples,
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["documents"] });
      toast.success(r.added ? `Added ${r.added} policies to Documents` : "They are already in Documents", {
        description: r.added ? "They are being read now. Then scan them from Start here." : undefined,
        action: { label: "Open Documents", onClick: () => go("#/documents") },
      });
    },
    onError: (e) => toast.error((e as Error).message),
  });
  if (policies.isError) return <p className="p-6 text-muted">The sample policies are not installed on this server.</p>;

  const all = policies.data ?? [];
  const demo = all.filter((p) => p.in_demo);
  const conflicts = key.data?.conflicts ?? [];
  const count = (doc: string) => conflicts.filter((c) => c.a.doc === doc || c.b.doc === doc).length;
  const demoIds = new Set(demo.map((p) => p.doc_id));
  const inDemo = conflicts.filter((c) => demoIds.has(c.a.doc) && demoIds.has(c.b.doc));
  const demoConflicts = inDemo.length;
  const demoCount = (doc: string) => inDemo.filter((c) => c.a.doc === doc || c.b.doc === doc).length;
  const toggle = (id: string) =>
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id].slice(-2)));

  return (
    <div className={page}>
      <PageHeader
        title="Sample policies"
        description="Policies from an invented airline, with conflicts planted on purpose so you can test the app."
      />

      <Card
        title="Quick demo"
        description={`${demo.length} policies about spending money, ${demoConflicts} planted conflicts between them`}
        icon="play"
        tint="indigo"
        actions={
          <button className={primary} disabled={load.isPending} onClick={() => load.mutate("demo")}>
            {load.isPending && load.variables === "demo" ? "Adding" : "Add to my documents"}
          </button>
        }
      >
        <div className="grid gap-3 sm:grid-cols-3">
          {demo.map((p) => (
            <a
              key={p.doc_id}
              href={`#/samples/${p.doc_id}`}
              className="group rounded-ctl border border-border p-3 transition-colors hover:border-border-strong hover:bg-surface-2/50"
            >
              <p className="font-medium group-hover:text-accent">{p.title}</p>
              <p className="mt-0.5 text-xs text-muted">
                {p.owner} · <span className="font-mono">{p.doc_id}</span>
              </p>
              <p className="mt-2 text-xs font-medium text-tone-fuchsia">{demoCount(p.doc_id)} conflicts with the other two</p>
            </a>
          ))}
        </div>
        <p className="mt-4 text-sm text-muted">
          Then scan them and check the results against the{" "}
          <a className="font-medium text-accent hover:underline" href="#/answer-key">
            answer key
          </a>
          .
        </p>
      </Card>

      <Card
        title={`All ${all.length} sample policies`}
        description={`${conflicts.length} planted conflicts across HR, IT, operations and finance`}
        icon="samples"
        tint="slate"
        flush
        actions={
          <>
            {showAll && (
              <button
                className={button}
                disabled={selected.length !== 2}
                onClick={() => go(`#/sample-compare?a=${selected[0]}&b=${selected[1]}`)}
              >
                <Icon name="compare" />
                Compare{selected.length ? ` (${selected.length}/2)` : ""}
              </button>
            )}
            {showAll && (
              <button className={button} disabled={load.isPending} onClick={() => load.mutate("full")}>
                {load.isPending && load.variables === "full" ? "Adding" : `Add all ${all.length}`}
              </button>
            )}
            <button className={button} onClick={() => setShowAll((v) => !v)} aria-expanded={showAll}>
              {showAll ? "Hide" : "Show all"}
            </button>
          </>
        }
      >
        {showAll && <PolicyTable rows={all} count={count} selected={selected} toggle={toggle} />}
      </Card>
    </div>
  );
}

function PolicyTable({
  rows,
  count,
  selected,
  toggle,
}: {
  rows: SamplePolicy[];
  count: (doc: string) => number;
  selected: string[];
  toggle: (id: string) => void;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse">
        <thead className="border-b border-border">
          <tr>
            <th className={`${th} w-10`} />
            <th className={th}>Policy</th>
            <th className={th}>Owner</th>
            <th className={th}>Planted conflicts</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((p) => (
            <tr key={p.doc_id} className={tr}>
              <td className={td}>
                <input
                  type="checkbox"
                  className="size-4 accent-accent"
                  aria-label={`Select ${p.title}`}
                  checked={selected.includes(p.doc_id)}
                  onChange={() => toggle(p.doc_id)}
                />
              </td>
              <td className={td}>
                <a className="font-medium hover:text-accent hover:underline" href={`#/samples/${p.doc_id}`}>
                  {p.title}
                </a>
                <span className="ml-2 font-mono text-xs text-muted">{p.doc_id}</span>
                {p.in_demo && (
                  <span className="ml-2 rounded-full bg-tone-indigo-soft px-2 py-0.5 text-xs font-medium text-tone-indigo">
                    In demo
                  </span>
                )}
              </td>
              <td className={`${td} text-muted`}>{p.owner}</td>
              <td className={`${td} font-mono tabular`}>{count(p.doc_id)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
