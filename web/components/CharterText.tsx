/**
 * The charter in plain words, one numbered clause per rule, grouped by section. With `before`, it
 * shows a redline: struck clauses that change, new wording beside them. Lint findings sit beside
 * the clause they are about, so nobody reads past a dangerous one.
 */
import { type Charter, explain, type Finding, redline, SECTION_TITLES } from "@cohold/protocol";

export function CharterText({
  charter,
  before,
  findings = [],
  machine = false,
}: {
  charter: Charter;
  before?: Charter;
  findings?: Finding[];
  machine?: boolean;
}) {
  const sentences = explain(charter);
  const lines = before ? redline(before, charter) : null;
  const sections = Object.keys(SECTION_TITLES).filter((s) =>
    (lines ?? sentences).some((x) => x.section === s),
  );
  const near = (path: string) =>
    findings.filter(
      (f) => f.path === path || f.path.startsWith(`${path}.`) || path.startsWith(`${f.path}.`),
    );
  let n = 0;
  return (
    <div className="charter">
      {lines ? null : (
        <p className="legend" style={{ marginBottom: "1.6em" }}>
          Cohold&apos;s code enforces every clause except those marked
          <i className="open" />
          kept by the company.
        </p>
      )}
      {sections.map((sec) => (
        <section key={sec} aria-labelledby={`sec-${sec}`}>
          <h3 id={`sec-${sec}`}>{SECTION_TITLES[sec]}</h3>
          <ol>
            {(lines ?? sentences)
              .filter((x) => x.section === sec)
              .map((x) => {
                n += 1;
                if (lines) {
                  const r = x as (typeof lines)[number];
                  return (
                    <li key={`${r.path}-${String(n)}`} id={`c-${r.path}`}>
                      <span className="n">{n}</span>
                      {r.kind === "same" ? r.after : null}
                      {r.kind !== "same" && r.before ? (
                        <del className="clause-del">{r.before}</del>
                      ) : null}
                      {r.kind !== "same" && r.before && r.after ? " " : null}
                      {r.kind !== "same" && r.after ? (
                        <ins className="clause-ins">{r.after}</ins>
                      ) : null}
                    </li>
                  );
                }
                const s = x as (typeof sentences)[number];
                const f = near(s.path);
                return (
                  <li key={`${s.path}-${String(n)}`} id={`c-${s.path}`}>
                    <span className="n">{n}</span>
                    {s.text}
                    {!s.machine && s.section !== "clauses" ? (
                      <span className="kept" title="Cohold does not enforce this one yet">
                        <span className="sr-only">
                          Kept by the company: Cohold does not enforce this one yet.
                        </span>
                        <span aria-hidden="true">Kept by the company</span>
                      </span>
                    ) : null}
                    {machine && s.machine ? (
                      <code className="muted" style={{ display: "block", fontSize: "0.72rem" }}>
                        {s.path}
                      </code>
                    ) : null}
                    {f.map((x) => (
                      <span
                        key={x.code}
                        className={`note finding ${x.level === "danger" ? "danger" : x.level === "warn" ? "warn" : ""}`}
                      >
                        <strong>
                          {x.level === "danger" ? "Danger" : x.level === "warn" ? "Check" : "Note"}:
                        </strong>{" "}
                        {x.text}
                      </span>
                    ))}
                  </li>
                );
              })}
          </ol>
        </section>
      ))}
    </div>
  );
}
