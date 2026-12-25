import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { api, type SearchHit } from "../api";
import { button, field, page, panel, primary } from "../ui";
import { EmptyState, PageHeader, Skeleton } from "../components/Page";
import { PageGuide } from "../components/PageGuide";

// A page for trying the hybrid search by hand. Two ways in:
//   - type any text (the api embeds it), or
//   - press "Find related" on a result, which does what the scan will do for each clause:
//     use that clause as the query and leave out its own document version.
// Each hit shows one plain figure, "% match" (the reranker's score from 0 to 1). The highlighted
// ones are the few that survive the reranker threshold, the cap of 8 and MMR, so they would be sent
// to the conflict check; the others are dimmed. The search ranks and merge score are in the tooltip.

type Mode = { kind: "text"; query: string } | { kind: "related"; hit: SearchHit };

export function Search() {
  const [input, setInput] = useState("");
  const [mode, setMode] = useState<Mode | null>(null);

  const results = useQuery({
    queryKey: ["search", mode?.kind, mode?.kind === "text" ? mode.query : mode?.hit.chunk_id],
    queryFn: () => (mode!.kind === "text" ? api.search(mode!.query) : api.related(mode!.hit.chunk_id)),
    enabled: mode !== null,
  });

  return (
    <div className={`${page} max-w-4xl`}>
      <PageHeader title="Search" description="Find every clause about a topic, in all your policies." />
      <PageGuide
        id="search"
        purpose="Type a topic in your own words. Matching clauses come back even if they use different words."
        steps={[
          "Search for a topic, such as claim deadlines.",
          "Each result names the policy, section and page.",
          "Press Find related to see similar clauses in other policies.",
        ]}
      />
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (input.trim()) setMode({ kind: "text", query: input.trim() });
        }}
      >
        <input
          className={field}
          placeholder="For example: claim deadlines"
          aria-label="Search for a topic"
          value={input}
          onChange={(e) => setInput(e.target.value)}
        />
        <button className={primary} disabled={!input.trim()}>
          Search
        </button>
      </form>

      {mode?.kind === "related" && (
        <div className={`${panel} space-y-1 p-3`}>
          <p className="text-muted">
            Clauses related to {mode.hit.title} v{mode.hit.version_label}, {mode.hit.heading_path}. Its own version is left out.
          </p>
          <p className="whitespace-pre-wrap">{mode.hit.text}</p>
        </div>
      )}

      {results.isFetching && (
        <div className="space-y-3" role="status" aria-label="Searching">
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
        </div>
      )}
      {results.isError && (
        <p role="alert" className="text-danger">
          {(results.error as Error).message}
        </p>
      )}
      {results.isSuccess && !results.isFetching && results.data.length === 0 && (
        <div className={panel}>
          <EmptyState
            icon="search"
            title="No matching clauses"
            description="Try other words, or check that your documents show as ready."
          />
        </div>
      )}

      <ol className={`space-y-3 ${results.isFetching ? "hidden" : ""}`}>
        {results.data?.map((h, i) => (
          <li key={h.chunk_id} className={`${panel} space-y-2 p-3 ${h.kept ? "" : "opacity-60"}`}>
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="text-muted">{i + 1}</span>
              <span className="font-medium">
                {h.title} v{h.version_label}
              </span>
              <span className="text-muted">
                {h.heading_path}
                {h.page ? `, page ${h.page}` : ""}
              </span>
              {/* One plain match figure; the ranking details stay in the tooltip for admins tuning search. */}
              <span
                className="ml-auto flex items-center gap-3 text-xs"
                title={`Meaning rank ${h.vector_rank ?? "none"}, words rank ${h.keyword_rank ?? "none"}, merge score ${h.score.toFixed(4)}${h.kept ? ", sent to the conflict check" : ""}`}
              >
                <span className={`rounded-full px-2 py-0.5 font-medium ${h.kept ? "bg-accent-soft text-accent" : "bg-surface-2 text-muted"}`}>
                  {Math.round(h.rerank_score * 100)}% match
                </span>
              </span>
            </div>
            <p className="line-clamp-4 whitespace-pre-wrap">{h.text}</p>
            <button className={button} onClick={() => setMode({ kind: "related", hit: h })}>
              Find related
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}
