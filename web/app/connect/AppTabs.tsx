"use client";

import { type KeyboardEvent, type ReactNode, useEffect, useRef, useState } from "react";

export interface AppTab {
  id: string;
  name: string;
  panel: ReactNode;
  /** Its steps carry their own copyable command, so the shared address isn't shown. */
  ownCopy?: boolean;
}

/**
 * One app's steps at a time. The tab follows the address's #fragment, so /connect#chatgpt opens on
 * ChatGPT, and arrow keys move between tabs as WAI-ARIA's tabs pattern has it.
 */
export function AppTabs({ tabs, address }: { tabs: AppTab[]; address: ReactNode }) {
  const [on, setOn] = useState(tabs[0]?.id ?? "");
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});

  useEffect(() => {
    const pick = () => {
      const h = window.location.hash.slice(1);
      if (tabs.some((t) => t.id === h)) setOn(h);
    };
    pick();
    window.addEventListener("hashchange", pick);
    return () => window.removeEventListener("hashchange", pick);
  }, [tabs]);

  const choose = (id: string, focus = false) => {
    setOn(id);
    history.replaceState(null, "", `#${id}`);
    if (focus) refs.current[id]?.focus();
  };

  const onKey = (e: KeyboardEvent) => {
    const i = tabs.findIndex((t) => t.id === on);
    const to =
      e.key === "ArrowRight"
        ? (i + 1) % tabs.length
        : e.key === "ArrowLeft"
          ? (i - 1 + tabs.length) % tabs.length
          : e.key === "Home"
            ? 0
            : e.key === "End"
              ? tabs.length - 1
              : -1;
    const t = tabs[to];
    if (!t) return;
    e.preventDefault();
    choose(t.id, true);
  };

  return (
    <div className="cx-tabs">
      <div className="cx-tablist" role="tablist" aria-label="Your app" onKeyDown={onKey}>
        {tabs.map((t) => (
          <button
            key={t.id}
            ref={(el) => {
              refs.current[t.id] = el;
            }}
            type="button"
            role="tab"
            id={`tab-${t.id}`}
            aria-selected={on === t.id}
            aria-controls={`panel-${t.id}`}
            tabIndex={on === t.id ? 0 : -1}
            onClick={() => choose(t.id)}
          >
            {t.name}
          </button>
        ))}
      </div>
      {tabs.find((t) => t.id === on)?.ownCopy ? null : address}
      {tabs.map((t) => (
        <section
          key={t.id}
          role="tabpanel"
          id={`panel-${t.id}`}
          aria-labelledby={`tab-${t.id}`}
          hidden={on !== t.id}
          className="cx-panel"
        >
          {t.panel}
        </section>
      ))}
    </div>
  );
}
