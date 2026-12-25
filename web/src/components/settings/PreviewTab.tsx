import { type PreviewResult } from "../../api";
import { panel, primary } from "../../ui";
import { SectionHeader } from "../SectionHeader";
import { sectionFor } from "./sections";

// Preview runs 20 random chunks through the real search, rerank and judge with the choices on the
// other tabs (saved or not), stores nothing, and shows what it used. The tiles below are what a full
// scan of the library would roughly cost, so a change can be tried before a long scan is started.

// A tile's value is coloured only when the colour means something: red for conflicts, amber for
// possible conflicts and dropped quotes, as on the Findings page.
function Tile({ label, value, wide, color }: { label: string; value: string; wide?: boolean; color?: string }) {
  return (
    <div className={`${panel} px-4 py-3 ${wide ? "md:col-span-2" : ""}`}>
      <p className="text-muted">{label}</p>
      <p className={`font-mono text-xl font-medium ${color ?? ""}`}>{value}</p>
    </div>
  );
}

export function PreviewTab({
  result,
  running,
  error,
  unsaved,
  onRun,
}: {
  result: PreviewResult | undefined;
  running: boolean;
  error: string | null;
  unsaved: boolean;
  onRun: () => void;
}) {
  const head = sectionFor("preview");
  return (
    <section aria-label="Preview" className="space-y-3">
      <SectionHeader icon={head.icon} tint={head.tone} title={head.title} description={head.description}>
        <span className="text-muted">About 100,000 tokens</span>
        <button className={primary} disabled={running} onClick={onRun}>
          {running ? "Running preview" : "Run preview on 20 chunks"}
        </button>
      </SectionHeader>
      {error && <p className="text-danger">{error}</p>}
      {result && (
        <>
          {unsaved && <p className="text-muted">This preview used the choices on the other tabs, which are not saved yet.</p>}
          <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-4">
            <Tile label="Chunks sampled" value={String(result.clauses)} />
            <Tile label="Pairs sent to the judge" value={String(result.pairs)} />
            <Tile label="Conflicts" value={String(result.conflicts)} color="text-danger" />
            <Tile label="Possible" value={String(result.possible)} color="text-warn" />
            <Tile label="Dropped, quote not found" value={String(result.unverified)} />
            <Tile label="Failed calls" value={String(result.failed)} />
            <Tile label="Tokens used" value={result.tokens.toLocaleString()} />
            <Tile label="Time" value={`${result.seconds} s`} />
            <Tile
              label={`Full scan of ${result.library_chunks} chunks`}
              value={`about ${result.full_scan_tokens.toLocaleString()} tokens`}
              wide
            />
          </div>
        </>
      )}
      {!result && !running && !error && <p className="text-muted">No preview has been run yet.</p>}
    </section>
  );
}
