"use client";

import { post } from "@/lib/api";

/** Shown when the owner's sign-in is over an hour old: reading works, changing needs a fresh one. */
export function FreshNote() {
  return (
    <p className="note warn adm-fresh">
      You can look around, but changing anything needs a sign-in from the last hour.{" "}
      <button
        type="button"
        className="btn small"
        onClick={() =>
          void post("/api/auth/signout").finally(() =>
            window.location.assign("/signin?next=/admin"),
          )
        }
      >
        Sign in again
      </button>
    </p>
  );
}
