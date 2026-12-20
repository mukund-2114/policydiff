import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useEffect, useState } from "react";
import { api, type EmbedPick, type ModelPick, type RerankPick } from "../api";
import { KeysTab } from "../components/settings/KeysTab";
import { ModelsTab } from "../components/settings/ModelsTab";
import { NumbersTab, type PipelineValues } from "../components/settings/NumbersTab";
import { OverviewTab } from "../components/settings/OverviewTab";
import { PreviewTab } from "../components/settings/PreviewTab";
import { sectionFor } from "../components/settings/sections";
import { Tabs, type TabItem } from "../components/Tabs";
import { button, primary } from "../ui";

// The Settings page, for admins. Tabs: Overview (plain words: how a scan works, a thoroughness
// level, which model does what), Models, Keys, Advanced (every search and ranking number, one group
// at a time) and Preview. A bar at the top stays in view
// with the Save and Preview buttons and says whether anything is unsaved. A dot on a tab shows where
// the unsaved change is, and a grey count shows how many numbers on it differ from their default.
// Keys are the exception: each one is tested and saved by its own buttons, at once.

const GROUP_ORDER = ["Search", "Ranking", "Multi-query", "Chunking"];
const TAB_KEY = "settings-tab";

export function Settings() {
  const qc = useQueryClient();
  const settings = useQuery({ queryKey: ["settings"], queryFn: api.settings });
  const [chat, setChat] = useState<ModelPick | null>(null);
  const [vision, setVision] = useState<ModelPick | null>(null);
  const [rerank, setRerank] = useState<RerankPick | null>(null);
  const [embed, setEmbed] = useState<EmbedPick | null>(null);
  const [pipeline, setPipeline] = useState<PipelineValues | null>(null);
  const [tab, setTabState] = useState(() => localStorage.getItem(TAB_KEY) ?? "overview");
  const [group, setGroup] = useState("Search");
  const setTab = (id: string) => {
    setTabState(id);
    localStorage.setItem(TAB_KEY, id);
  };

  useEffect(() => {
    if (settings.data) {
      setChat(settings.data.chat);
      setVision(settings.data.vision);
      setRerank(settings.data.rerank);
      setEmbed({ provider: settings.data.embed.provider as EmbedPick["provider"], model: settings.data.embed.model, base_url: settings.data.embed.base_url });
      setPipeline(Object.fromEntries(settings.data.pipeline.map((p) => [p.key, p.value])));
    }
  }, [settings.data]);

  const choices = chat && vision && rerank && embed && pipeline ? { chat, vision, rerank, embed, pipeline } : null;
  const reindex = useMutation({
    mutationFn: api.reindex,
    onSuccess: () => qc.invalidateQueries({ queryKey: ["settings"] }),
  });
  const reset = useMutation({
    mutationFn: api.resetPipeline,
    onSuccess: () => qc.invalidateQueries({ queryKey: ["settings"] }),
  });
  const save = useMutation({
    mutationFn: () => api.saveSettings(choices!),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["settings"] });
      toast.success("Settings saved");
    },
  });
  const preview = useMutation({ mutationFn: () => api.previewSettings(choices!) });

  if (settings.isError) return <p className="p-6 text-danger">Only an admin can open Settings.</p>;
  if (!settings.data || !choices) return null;
  const s = settings.data;

  const savedEmbed = { provider: s.embed.provider, model: s.embed.model, base_url: s.embed.base_url };
  const savedPipeline: PipelineValues = Object.fromEntries(s.pipeline.map((x) => [x.key, x.value]));
  const embedChanged = embed!.provider !== savedEmbed.provider || embed!.model !== savedEmbed.model;
  const modelsDirty =
    JSON.stringify({ chat, vision, rerank, embed }) !==
    JSON.stringify({ chat: s.chat, vision: s.vision, rerank: s.rerank, embed: savedEmbed });
  const groups = [...new Set(s.pipeline.map((p) => p.group))].sort((a, b) => {
    const rank = (g: string) => (GROUP_ORDER.includes(g) ? GROUP_ORDER.indexOf(g) : GROUP_ORDER.length);
    return rank(a) - rank(b);
  });
  const inGroup = (g: string) => s.pipeline.filter((p) => p.group === g);
  const groupDirty = (g: string) => inGroup(g).some((p) => pipeline![p.key] !== savedPipeline[p.key]);
  const groupChanged = (g: string) => inGroup(g).filter((p) => pipeline![p.key] !== p.default).length;
  const dirty = modelsDirty || groups.some(groupDirty);

  const makeTab = (id: string, label: string, extra: Partial<TabItem> = {}): TabItem => {
    const sec = sectionFor(id);
    return { id, label, icon: sec.icon, tint: sec.tone, ...extra };
  };
  const numbersDirty = groups.some(groupDirty);
  const numbersChanged = groups.reduce((n, g) => n + groupChanged(g), 0);
  const tabs: TabItem[] = [
    makeTab("overview", "Overview", { dot: numbersDirty }),
    makeTab("models", "Models", { dot: modelsDirty }),
    makeTab("keys", "Keys"),
    makeTab("advanced", "Advanced", {
      count: numbersChanged,
      countTitle: `${numbersChanged} number(s) differ from the default`,
      dot: numbersDirty,
    }),
    makeTab("preview", "Try it"),
  ];
  const active = tabs.some((t) => t.id === tab) ? tab : "overview";

  const runSave = () => {
    if (!embedChanged || window.confirm("Embed every chunk again with the new model? This costs money and takes a while.")) save.mutate();
  };
  const runPreview = () => {
    setTab("preview");
    preview.mutate();
  };
  const resetAll = () => {
    if (window.confirm("Put every search and ranking number back to its default?")) reset.mutate();
  };

  return (
    <div>
      <div className="sticky top-0 z-10 border-b border-border bg-bg">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-4 gap-y-2 px-4 pt-4 pb-3">
          <h1 className="order-1 heading-6">Settings</h1>
          <p className="order-3 basis-full empty:hidden md:order-2 md:flex-1 md:basis-0" role="status">
            {save.isError ? (
              <span className="text-danger">{(save.error as Error).message}</span>
            ) : save.isPending ? (
              <span className="text-muted">Saving</span>
            ) : dirty ? (
              <span className="inline-flex items-center gap-2">
                <span className="size-1.5 rounded-full bg-accent" />
                Unsaved changes
              </span>
            ) : save.isSuccess ? (
              <span className="text-ok">Saved</span>
            ) : null}
          </p>
          <div className="order-2 ml-auto flex gap-2 md:order-3">
            <button className={button} disabled={preview.isPending} onClick={runPreview}>
              {preview.isPending ? "Trying" : "Try it"}
            </button>
            <button className={primary} disabled={!dirty || save.isPending} onClick={runSave}>
              Save choices
            </button>
          </div>
        </div>
        <div className="mx-auto max-w-5xl px-4">
          <Tabs tabs={tabs} active={active} onChange={setTab} label="Settings sections" />
        </div>
      </div>

      <div className="mx-auto max-w-5xl px-4 py-4">
        {active === "overview" && (
          <OverviewTab
            s={s}
            values={pipeline!}
            params={s.pipeline}
            onPick={(v) => setPipeline({ ...pipeline!, ...v })}
            goTo={setTab}
          />
        )}
        {active === "models" && (
          <ModelsTab
            s={s}
            chat={chat!}
            vision={vision!}
            rerank={rerank!}
            embed={embed!}
            setChat={setChat}
            setVision={setVision}
            setRerank={setRerank}
            setEmbed={setEmbed}
            embedChanged={embedChanged}
            reindex={{
              run: () => reindex.mutate(),
              pending: reindex.isPending,
              error: reindex.isError ? (reindex.error as Error).message : null,
            }}
          />
        )}
        {active === "keys" && <KeysTab keys={s.keys} />}
        {active === "advanced" && (
          <div className="space-y-4">
            <p className="rounded-ctl border border-border bg-surface-2 px-3 py-2 text-sm text-muted">
              Most teams never change these. The thoroughness level on Overview sets them for you.
            </p>
            <div role="tablist" aria-label="Number groups" className="inline-flex flex-wrap gap-1 rounded-ctl border border-border bg-surface-2 p-1">
              {groups.map((g) => (
                <button
                  key={g}
                  role="tab"
                  aria-selected={group === g}
                  onClick={() => setGroup(g)}
                  className={`inline-flex h-7 items-center gap-2 rounded-sm px-3 font-medium transition-colors ${
                    group === g ? "bg-surface text-text shadow-xs ring-1 ring-border" : "text-muted hover:text-text"
                  }`}
                >
                  {sectionFor(g).title}
                  {groupDirty(g) && <span className="size-1.5 rounded-full bg-accent" />}
                </button>
              ))}
            </div>
          <NumbersTab
            group={groups.includes(group) ? group : groups[0]}
            params={s.pipeline}
            values={pipeline!}
            saved={savedPipeline}
            onChange={(key, value) => setPipeline({ ...pipeline!, [key]: value })}
            onResetAll={resetAll}
            resetting={reset.isPending}
            resetError={reset.isError ? (reset.error as Error).message : null}
          />
          </div>
        )}
        {active === "preview" && (
          <PreviewTab
            result={preview.data}
            running={preview.isPending}
            error={preview.isError ? (preview.error as Error).message : null}
            unsaved={dirty}
            onRun={runPreview}
          />
        )}
      </div>
    </div>
  );
}
