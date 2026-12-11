"use client";

import { useState } from "react";
import { Act } from "../Act";

export function NoticeEditor({
  text: initial,
  tone: initialTone,
}: {
  text: string;
  tone: "info" | "warn";
}) {
  const [text, setText] = useState(initial);
  const [tone, setTone] = useState<"info" | "warn">(initialTone);
  return (
    <div className="stack">
      <div className="field">
        <label htmlFor="notice">Words</label>
        <textarea
          id="notice"
          maxLength={280}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Cohold is moving to a new database on Sunday; signing pauses for an hour."
          style={{ minHeight: 70 }}
        />
      </div>
      <fieldset className="tone-pick">
        <legend className="small">How it reads</legend>
        <label>
          <input
            type="radio"
            name="tone"
            checked={tone === "info"}
            onChange={() => setTone("info")}
          />{" "}
          News
        </label>
        <label>
          <input
            type="radio"
            name="tone"
            checked={tone === "warn"}
            onChange={() => setTone("warn")}
          />{" "}
          Warning
        </label>
      </fieldset>
      {text.trim() ? (
        <div>
          <p className="small muted" style={{ margin: "0 0 4px" }}>
            Preview
          </p>
          <p className={`site-notice ${tone}`}>{text}</p>
        </div>
      ) : null}
      <div className="row">
        <Act
          act={{ op: "notice", text, tone }}
          label={initial ? "Update the notice" : "Put it up"}
          tone="primary"
        />
        {initial ? <Act act={{ op: "notice", text: "", tone }} label="Take it down" /> : null}
      </div>
    </div>
  );
}
