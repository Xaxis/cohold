"use client";

import { post } from "@/lib/api";

export function SignOut({ className = "btn ghost small" }: { className?: string }) {
  return (
    <button
      type="button"
      className={className}
      onClick={async () => {
        await post("/api/auth/signout");
        window.location.assign("/");
      }}
    >
      Sign out
    </button>
  );
}
