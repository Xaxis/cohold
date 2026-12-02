"use client";

import { post } from "@/lib/api";

export function SignOut() {
  return (
    <button
      type="button"
      className="btn ghost small"
      onClick={async () => {
        await post("/api/auth/signout");
        window.location.assign("/");
      }}
    >
      Sign out
    </button>
  );
}
