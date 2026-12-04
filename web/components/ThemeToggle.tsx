"use client";
import { useEffect, useState } from "react";

type Theme = "light" | "dark" | "system";
const NEXT: Record<Theme, Theme> = { system: "light", light: "dark", dark: "system" };
const WORD: Record<Theme, string> = { system: "Auto", light: "Light", dark: "Dark" };

/** Paper, vault, or whatever the system says: one button cycles them. */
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
  return (
    <button
      type="button"
      className="theme"
      onClick={choose}
      aria-label={`${WORD[theme]} theme, press to change`}
      title={`${WORD[theme]} theme`}
    >
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        aria-hidden="true"
      >
        {theme === "light" ? (
          <>
            <circle cx="12" cy="12" r="4.2" />
            <path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6" />
          </>
        ) : theme === "dark" ? (
          <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z" />
        ) : (
          <>
            <circle cx="12" cy="12" r="8.5" />
            <path d="M12 3.5v17A8.5 8.5 0 0 0 12 3.5Z" fill="currentColor" />
          </>
        )}
      </svg>
    </button>
  );
}
