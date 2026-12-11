/**
 * The owner's switches, kept in cohold.settings: whether new accounts may be made, and a notice
 * shown at the top of every page. Read once per request; a missing row is the default.
 */
import { pg } from "./db";

export interface Notice {
  text: string;
  tone: "info" | "warn";
}

export interface Settings {
  signupsOpen: boolean;
  notice: Notice | null;
}

const DEFAULTS: Settings = { signupsOpen: true, notice: null };

export async function getSettings(): Promise<Settings> {
  const rows = await pg()<{ key: string; value: unknown }[]>`
    select key, value from cohold.settings where key in ('signups_open', 'notice')`;
  const s: Settings = { ...DEFAULTS };
  for (const r of rows) {
    if (r.key === "signups_open" && typeof r.value === "boolean") s.signupsOpen = r.value;
    if (r.key === "notice" && r.value && typeof r.value === "object") {
      const n = r.value as Partial<Notice>;
      if (typeof n.text === "string" && n.text.trim())
        s.notice = { text: n.text.slice(0, 280), tone: n.tone === "warn" ? "warn" : "info" };
    }
  }
  return s;
}

export async function setSetting(
  key: "signups_open" | "notice",
  value: unknown,
  by: string,
): Promise<void> {
  await pg()`
    insert into cohold.settings (key, value, updated_by) values (${key}, ${pg().json(value as never)}, ${by})
    on conflict (key) do update set value = excluded.value, updated_at = now(), updated_by = excluded.updated_by`;
}

/** Refuses a new account while sign-ups are closed. */
export async function signupsOpen(): Promise<boolean> {
  return (await getSettings()).signupsOpen;
}
