"use client";

import { useSyncExternalStore } from "react";

import { key } from "./theme-preference";

const choices = { system: "Sistemska", light: "Svetla", dark: "Tamna" } as const;
type Theme = keyof typeof choices;

function subscribe(update: () => void) {
  const observer = new MutationObserver(update);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  function sync(event: StorageEvent) {
    if (event.key === key || event.key === null) apply(event.newValue);
  }
  window.addEventListener("storage", sync);
  return () => {
    observer.disconnect();
    window.removeEventListener("storage", sync);
  };
}

function apply(theme: string | null) {
  if (theme === "light" || theme === "dark") document.documentElement.dataset.theme = theme;
  else delete document.documentElement.dataset.theme;
}

export function ThemeSelect() {
  const theme = useSyncExternalStore(subscribe, () => document.documentElement.dataset.theme ?? "system", () => "system");
  return <label className="theme-select field">Tema
    <select className="control" value={theme} onChange={event => {
      const value = event.target.value as Theme;
      apply(value);
      try { localStorage.setItem(key, value); } catch { /* Theme still applies to the current page. */ }
    }}>
      {Object.entries(choices).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
    </select>
  </label>;
}
