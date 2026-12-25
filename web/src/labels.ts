// Plain names for the five kinds of conflict the judge reports. Findings, Ask and the Answer key
// all show these, so they live in one place.
export const CONFLICT_TYPE: Record<string, string> = {
  numeric_mismatch: "Numbers differ",
  obligation_conflict: "Obligations conflict",
  scope_overlap: "Scope overlap",
  definition_mismatch: "Definitions differ",
  outdated_reference: "Outdated reference",
};
