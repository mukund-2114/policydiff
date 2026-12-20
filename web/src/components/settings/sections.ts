import { type Tone } from "../../ui";
import { type IconName } from "../Icon";

// What each section of the Settings page is called, what it is for, and its icon and colour. The tab
// row and the heading inside each tab both read this, so they cannot drift apart. The search number
// groups (Search, Ranking, Multi-query, Chunking) come from the api by name; a group this list does
// not know gets the plain fallback.

export type Section = { title: string; description: string; icon: IconName; tone: Tone };

const SECTIONS: Record<string, Section> = {
  overview: { title: "Overview", description: "", icon: "gauge", tone: "indigo" },
  models: {
    title: "Models",
    description: "Which AI model does each job. Applies to the next scan or question after Save choices.",
    icon: "chip",
    tone: "indigo",
  },
  keys: {
    title: "API keys",
    description: "Keys are tested, then stored encrypted and saved at once. A saved key is never shown again.",
    icon: "key",
    tone: "slate",
  },
  advanced: { title: "Advanced", description: "", icon: "sliders", tone: "slate" },
  Search: {
    title: "Finding matches",
    description: "How many clauses on the same topic are looked up, by meaning and by shared words.",
    icon: "search",
    tone: "sky",
  },
  Ranking: {
    title: "Shortlist",
    description: "How many of the matches go to the AI model to be judged.",
    icon: "sliders",
    tone: "teal",
  },
  "Multi-query": {
    title: "Other wordings",
    description: "Also search each question or clause in other words, to catch conflicts worded differently.",
    icon: "layers",
    tone: "violet",
  },
  Chunking: {
    title: "Cutting into clauses",
    description: "How documents are split. A change applies when a document is cut again.",
    icon: "split",
    tone: "fuchsia",
  },
  preview: {
    title: "Try it",
    description: "Run the choices on 20 random clauses before a full scan. Nothing is stored.",
    icon: "play",
    tone: "indigo",
  },
};

export function sectionFor(id: string): Section {
  return SECTIONS[id] ?? { title: id, description: "", icon: "sliders", tone: "slate" };
}
