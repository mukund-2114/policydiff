import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { api, type AnswerItem, type AnswerSide } from "../api";
import { fieldBase, ghost, page } from "../ui";
import { Badge } from "../components/Badge";
import { Card, EmptyState, PageHeader, Skeleton } from "../components/Page";
import { Tabs } from "../components/Tabs";
import { CONFLICT_TYPE } from "../labels";

// The list of conflicts planted in the Northwind sample policies, and of near misses that look
// like conflicts but are not. Run a scan on the samples and check the findings against this list.
// One card per item, with the two clauses next to each other (stacked on a phone).

const KIND = { clause: "Text", table: "Table", figure: "Picture" } as const;
const MODALITY: Record<string, string> = { text: "In text", table: "In a table", figure: "In a picture" };

function Side({ label, s }: { label: string; s: AnswerSide }) {
  return (
    <div className="min-w-0 rounded-lg border border-border bg-surface-2/50 px-3 py-2">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <span className="caption-3 text-accent">{label}</span>
        <span className="title-4">{s.title}</span>
        <span className="font-mono text-xs text-muted">
          {s.doc} {s.ref}
        </span>
        {s.kind !== "clause" && <Badge>{KIND[s.kind]}</Badge>}
      </div>
      <p className="mt-1 whitespace-pre-wrap text-muted">{s.text}</p>
    </div>
  );
}

function Item({ item }: { item: AnswerItem }) {
  return (
    <li className="rounded-card border border-border bg-surface px-4 py-3 shadow-xs">
      <div className="flex flex-wrap items-center gap-2">
        <Badge>{item.id}</Badge>
        {item.type ? (
          <Badge tone="warn">{CONFLICT_TYPE[item.type] ?? item.type}</Badge>
        ) : (
          <Badge tone="ok">No conflict</Badge>
        )}
        {item.modality && <span className="text-xs text-muted">{MODALITY[item.modality]}</span>}
        <a className={`${ghost} ml-auto`} href={`#/sample-compare?item=${item.id}`}>
          Compare
        </a>
      </div>
      <div className="mt-3 grid gap-2 md:grid-cols-2">
        <Side label="A" s={item.a} />
        <Side label="B" s={item.b} />
      </div>
      <p className="mt-3">{item.note}</p>
    </li>
  );
}

export function AnswerKey() {
  const [tab, setTab] = useState<"conflicts" | "near_misses">("conflicts");
  const [type, setType] = useState("");
  const key = useQuery({ queryKey: ["answer-key"], queryFn: api.answerKey });

  if (key.isError)
    return (
      <div className={page}>
        <PageHeader title="Answer key" />
        <Card>
          <EmptyState title="No sample policies on this server" description="The Northwind sample set is not installed." />
        </Card>
      </div>
    );

  const data = key.data;
  const items = data ? data[tab].filter((i) => !type || i.type === type || i.modality === type) : [];
  const types = data ? [...new Set(data.conflicts.map((c) => c.type!))] : [];
  const modalities = data ? [...new Set(data.conflicts.map((c) => c.modality!))] : [];

  return (
    <div className={page}>
      <PageHeader
        title="Answer key"
        description="The conflicts planted in the sample policies, and near misses that only look like conflicts."
      />
      <div className="flex flex-wrap items-end gap-3 border-b border-border">
        <div className="mr-auto">
          <Tabs
            label="Answer key lists"
            active={tab}
            onChange={(t) => {
              setTab(t as typeof tab);
              setType("");
            }}
            tabs={[
              { id: "conflicts", label: "Conflicts", count: data?.conflicts.length },
              { id: "near_misses", label: "Near misses", count: data?.near_misses.length },
            ]}
          />
        </div>
        {tab === "conflicts" && (
          <select
            className={`${fieldBase} mb-2 w-full sm:w-56`}
            aria-label="Filter by type"
            value={type}
            onChange={(e) => setType(e.target.value)}
          >
            <option value="">All types</option>
            {types.map((t) => (
              <option key={t} value={t}>
                {CONFLICT_TYPE[t] ?? t}
              </option>
            ))}
            {modalities.map((m) => (
              <option key={m} value={m}>
                {MODALITY[m] ?? m}
              </option>
            ))}
          </select>
        )}
      </div>
      {!data ? (
        <div className="space-y-3">
          <Skeleton className="h-40" />
          <Skeleton className="h-40" />
        </div>
      ) : (
        <>
          <p className="text-muted">{items.length} shown</p>
          <ol className="space-y-3">
            {items.map((i) => (
              <Item key={i.id} item={i} />
            ))}
          </ol>
        </>
      )}
    </div>
  );
}
