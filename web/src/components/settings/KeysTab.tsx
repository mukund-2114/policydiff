import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api, type SettingsData } from "../../api";
import { button, field, panel, primary } from "../../ui";
import { Badge } from "../Badge";
import { SectionHeader } from "../SectionHeader";
import { sectionFor } from "./sections";

// The provider keys. Each row says at a glance whether a key is set and where it came from. A key
// is tested before it is saved, is stored encrypted, and is never shown again, so the box only ever
// takes a new key. A key saved here is used instead of the one in .env.

const PROVIDERS = [
  { id: "openai", label: "OpenAI", note: "Embeddings, the judge and Q&A use this by default." },
  { id: "anthropic", label: "Anthropic", note: "Only needed if you pick a Claude model." },
  { id: "cohere", label: "Cohere", note: "Only needed for the Cohere reranker. Chunk text is sent to Cohere." },
] as const;

type KeyState = SettingsData["keys"][string];

function KeyRow({ id, label, note, state }: { id: string; label: string; note: string; state: KeyState }) {
  const qc = useQueryClient();
  const [value, setValue] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const test = useMutation({
    mutationFn: () => api.testKey(id, value.trim() || undefined),
    onSuccess: (r) => setMessage({ ok: r.ok, text: r.message }),
    onError: (e: Error) => setMessage({ ok: false, text: e.message }),
  });
  const save = useMutation({
    mutationFn: (key: string | null) => api.saveSettings({ keys: { [id]: key } }),
    onSuccess: (_, key) => {
      setValue("");
      setMessage({ ok: true, text: key ? "Key tested and saved." : "Key removed." });
      qc.invalidateQueries({ queryKey: ["settings"] });
    },
    onError: (e: Error) => setMessage({ ok: false, text: e.message }),
  });

  return (
    <div className="grid items-start gap-x-4 gap-y-2 border-t border-border px-4 py-3 first:border-t-0 md:grid-cols-[15rem_1fr]">
      <div>
        <div className="flex items-center gap-2">
          <span className="font-medium">{label}</span>
          {state.set ? (
            <Badge tone="ok">{state.source === "settings" ? "Saved here" : "Set in .env"}</Badge>
          ) : (
            <Badge>Not set</Badge>
          )}
        </div>
        <p className="mt-1 text-muted">{note}</p>
      </div>
      <div className="space-y-2">
        <div className="flex flex-wrap gap-2">
          <input
            className={`${field} max-w-sm`}
            type="password"
            autoComplete="off"
            placeholder={state.set ? "Enter a new key to replace it" : "Paste a key"}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            aria-label={`${label} key`}
          />
          <button className={button} disabled={test.isPending || (!value.trim() && !state.set)} onClick={() => test.mutate()}>
            Test key
          </button>
          <button className={primary} disabled={save.isPending || !value.trim()} onClick={() => save.mutate(value.trim())}>
            Save key
          </button>
          {state.source === "settings" && (
            <button className={button} disabled={save.isPending} onClick={() => save.mutate(null)}>
              Remove key
            </button>
          )}
        </div>
        {message && <p className={message.ok ? "text-ok" : "text-danger"}>{message.text}</p>}
      </div>
    </div>
  );
}

export function KeysTab({ keys }: { keys: SettingsData["keys"] }) {
  const head = sectionFor("keys");
  return (
    <section aria-label="Keys" className="space-y-3">
      <SectionHeader icon={head.icon} tint={head.tone} title={head.title} description={head.description} />
      <div className={panel}>
        {PROVIDERS.map((x) => (
          <KeyRow key={x.id} {...x} state={keys[x.id]} />
        ))}
      </div>
    </section>
  );
}
