"use client";
import { useEffect, useState } from "react";

type Theme = "light" | "dark" | "system";
const NEXT: Record<Theme, Theme> = { system: "light", light: "dark", dark: "system" };

export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>("system");
  useEffect(() => {
    try {
      const t = localStorage.getItem("cohold.theme");
      if (t === "light" || t === "dark") setTheme(t);
    } catch {
      // Private mode: the system theme it is.
    }
  }, []);
  const choose = () => {
    const t = NEXT[theme];
    setTheme(t);
    try {
      if (t === "system") {
        localStorage.removeItem("cohold.theme");
        delete document.documentElement.dataset.theme;
      } else {
        localStorage.setItem("cohold.theme", t);
        document.documentElement.dataset.theme = t;
      }
    } catch {
      if (t !== "system") document.documentElement.dataset.theme = t;
    }
  };
  const label = theme === "dark" ? "Dark" : theme === "light" ? "Light" : "Auto";
  // The accessible name starts with the visible word (WCAG 2.5.3), then says what a press does.
  return (
    <button
      type="button"
      className="btn ghost small"
      onClick={choose}
      aria-label={`${label} theme, press to change`}
    >
      {label}
    </button>
  );
}
