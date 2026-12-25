import { type PipelineParam } from "../../api";

// Three ready-made levels for how hard a scan and Ask look for matching clauses, so a business user
// picks "how thorough" instead of tuning numbers (D73). Balanced is the server's defaults, read
// from the api, so it can never drift from them. Quick and Thorough change only the numbers listed;
// every number they leave out keeps its default. Chunking is never touched: it needs documents cut
// again, which a preset should not cause.

export type PresetId = "quick" | "balanced" | "thorough";

export type Preset = {
  id: PresetId;
  label: string;
  summary: string; // one line on what it is for
  checks: string; // the concrete effect, in numbers
  overrides: Record<string, number>;
};

export const PRESETS: Preset[] = [
  {
    id: "quick",
    label: "Quick",
    summary: "Lowest cost. Catches the clearest conflicts.",
    checks: "Checks up to 3 pairs per clause",
    overrides: {
      vector_results: 15,
      keyword_results: 15,
      fused_keep: 20,
      rerank_threshold: 0.6,
      max_candidates: 5,
      final_candidates: 3,
      scan_rewrites: 0,
      ask_rewrites: 1,
    },
  },
  {
    id: "balanced",
    label: "Balanced",
    summary: "The tuned default. Right for most teams.",
    checks: "Checks up to 5 pairs per clause",
    overrides: {},
  },
  {
    id: "thorough",
    label: "Thorough",
    summary: "Finds more, including differently worded conflicts. Costs more.",
    checks: "Checks up to 8 pairs per clause, each clause searched 3 ways",
    overrides: {
      vector_results: 40,
      keyword_results: 40,
      fused_keep: 50,
      rerank_threshold: 0.4,
      max_candidates: 12,
      final_candidates: 8,
      scan_rewrites: 2,
      ask_rewrites: 3,
    },
  },
];

// The full set of values a preset stands for: the defaults with its overrides on top.
export function presetValues(preset: Preset, params: PipelineParam[]): Record<string, number | string> {
  const out: Record<string, number | string> = {};
  for (const p of params) if (p.group !== "Chunking") out[p.key] = preset.overrides[p.key] ?? p.default;
  return out;
}

// Which preset the current values match, or null when someone has set numbers by hand.
export function matchPreset(values: Record<string, number | string>, params: PipelineParam[]): PresetId | null {
  const hit = PRESETS.find((pr) =>
    Object.entries(presetValues(pr, params)).every(([k, v]) => values[k] === v),
  );
  return hit?.id ?? null;
}
