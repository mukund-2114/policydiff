import { AnimatePresence, LayoutGroup, motion } from "motion/react";
import { useEffect, useState } from "react";
import { EASE } from "./Motion";
import type { User } from "../api";
import { ghost } from "../ui";
import { Icon, type IconName } from "./Icon";

// The app frame. Wide screens: a fixed sidebar with the workspace at the top, links in groups
// (daily work, reference, system) and the signed-in person at the bottom. Phones: a top bar with a
// menu button that slides the same sidebar in over the page.

type Item = { key: string; label: string; icon: IconName };

export function BrandMark({ size = 28 }: { size?: number }) {
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-ctl bg-accent font-semibold tracking-tight text-accent-text"
      style={{ width: size, height: size, fontSize: size * 0.4 }}
      aria-hidden="true"
    >
      PD
    </span>
  );
}

function initials(text: string) {
  const words = text.replace(/@.*/, "").split(/[\s._-]+/).filter(Boolean);
  return ((words[0]?.[0] ?? "") + (words[1]?.[0] ?? "")).toUpperCase() || "?";
}

function Group({ title, items, page }: { title: string; items: Item[]; page: string }) {
  if (items.length === 0) return null;
  return (
    <div>
      <p className="mb-1 px-3 text-xs font-medium uppercase tracking-wider text-subtle">{title}</p>
      <ul className="space-y-0.5">
        {items.map((i) => {
          const active = page === i.key || (i.key === "samples" && page === "sample-compare");
          return (
            <li key={i.key}>
              <a
                href={`#/${i.key}`}
                aria-current={active ? "page" : undefined}
                className={`relative flex h-8 items-center gap-2 rounded-ctl px-3 transition-colors duration-200 ${
                  active ? "font-medium text-text" : "text-muted hover:bg-surface-2 hover:text-text"
                }`}
              >
                {/* One highlight shared by all links: Motion slides it to the current one. */}
                {active && (
                  <motion.span
                    layoutId="nav-active"
                    className="absolute inset-0 rounded-ctl bg-surface shadow-xs ring-1 ring-border"
                    transition={{ duration: 0.5, ease: EASE }}
                  />
                )}
                <span className={`relative transition-colors duration-200 ${active ? "text-accent" : "text-subtle"}`}>
                  <Icon name={i.icon} />
                </span>
                <span className="relative">{i.label}</span>
              </a>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Sidebar({
  productName,
  user,
  page,
  showSamples,
  onSignOut,
  onClose,
}: {
  productName: string;
  user: User;
  page: string;
  showSamples: boolean;
  onSignOut: () => void;
  onClose?: () => void;
}) {
  const workspace: Item[] = [
    { key: "home", label: "Start here", icon: "home" },
    { key: "documents", label: "Documents", icon: "documents" },
    { key: "findings", label: "Findings", icon: "findings" },
    { key: "ask", label: "Ask", icon: "ask" },
    { key: "search", label: "Search", icon: "search" },
    { key: "compare", label: "Compare", icon: "compare" },
  ];
  const reference: Item[] = showSamples
    ? [
        { key: "samples", label: "Sample policies", icon: "samples" },
        { key: "answer-key", label: "Answer key", icon: "key" },
      ]
    : [];
  const system: Item[] = [
    { key: "status", label: "Status", icon: "status" },
    ...(user.role === "admin"
      ? [
          { key: "audit", label: "Audit log", icon: "audit" as const },
          { key: "settings", label: "Settings", icon: "settings" as const },
        ]
      : []),
  ];

  return (
    <div className="flex h-full flex-col bg-sidebar">
      <div className="flex items-center gap-2 px-4 pt-4 pb-3">
        <BrandMark size={28} />
        <span className="font-semibold">{productName}</span>
        {onClose && (
          <button className={`${ghost} ml-auto`} onClick={onClose} aria-label="Close menu">
            <Icon name="close" />
          </button>
        )}
      </div>

      <a
        href="#/account"
        title="Workspace and access"
        className="mx-3 mb-4 flex items-center gap-2 rounded-ctl border border-border bg-surface px-3 py-2 shadow-xs transition-colors duration-200 hover:border-border-strong"
      >
        <span className="inline-flex size-7 items-center justify-center rounded-sm bg-tone-indigo-soft text-tone-indigo">
          <Icon name="building" size={15} />
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-medium leading-tight">{user.workspace || "Workspace"}</p>
          <p className="text-xs capitalize leading-tight text-muted">{user.role}</p>
        </div>
      </a>

      {/* The desktop and phone sidebars each get their own group, so their highlights do not mix. */}
      <LayoutGroup id={onClose ? "nav-phone" : "nav-desk"}>
        <nav className="flex-1 space-y-6 overflow-y-auto px-3" aria-label="Main">
          <Group title="Workspace" items={workspace} page={page} />
          <Group title="Reference" items={reference} page={page} />
          <Group title="System" items={system} page={page} />
        </nav>
      </LayoutGroup>

      {/* The signed-in person. Clicking the name opens the Account page. */}
      <div className="flex items-center gap-1 border-t border-border px-2 py-2">
        <a
          href="#/account"
          aria-current={page === "account" ? "page" : undefined}
          className={`flex min-w-0 flex-1 items-center gap-2 rounded-ctl px-2 py-2 transition-colors duration-200 hover:bg-surface-2 ${
            page === "account" ? "bg-surface-2" : ""
          }`}
        >
          <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-tone-indigo-soft text-xs font-semibold text-tone-indigo">
            {initials(user.name || user.email)}
          </span>
          <span className="min-w-0">
            <span className="block truncate text-sm font-medium leading-tight">{user.name || user.email}</span>
            <span className="block truncate text-xs leading-tight text-muted" title={user.email}>
              {user.email}
            </span>
          </span>
        </a>
        <button className={ghost} onClick={onSignOut} title="Sign out" aria-label="Sign out">
          <Icon name="logout" />
        </button>
      </div>
    </div>
  );
}

export function Nav(props: {
  productName: string;
  user: User;
  page: string;
  showSamples: boolean;
  onSignOut: () => void;
}) {
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [props.page]); // close the phone menu after a link is followed

  return (
    <>
      <aside className="hidden border-r border-border md:sticky md:top-0 md:block md:h-screen md:w-60 md:shrink-0">
        <Sidebar {...props} />
      </aside>

      <div className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-border bg-surface px-4 md:hidden">
        <BrandMark size={26} />
        <span className="font-semibold">{props.productName}</span>
        <button className={`${ghost} ml-auto`} onClick={() => setOpen(true)} aria-label="Open menu">
          <Icon name="menu" size={18} />
        </button>
      </div>

      <AnimatePresence>
        {open && (
          <div className="fixed inset-0 z-40 md:hidden" role="dialog" aria-modal="true" aria-label="Menu">
            <motion.button
              className="absolute inset-0 bg-black/40"
              aria-label="Close menu"
              onClick={() => setOpen(false)}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
            />
            <motion.aside
              className="absolute inset-y-0 left-0 w-72 max-w-[85%] border-r border-border shadow-md"
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ duration: 0.28, ease: EASE }}
            >
              <Sidebar {...props} onClose={() => setOpen(false)} />
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
