/**
 * Something is on its way: a seal that turns quickly over the card it covers, an orbit tracing
 * round it, and a line saying exactly what is being waited for. It covers the card so nothing in
 * it can be pressed twice, and a screen reader hears the line once.
 */
import { Seal } from "./Seal";

export function Working({ what, detail }: { what: string; detail?: string }) {
  return (
    <div className="working" role="status" aria-live="polite">
      <div className="working-mark" aria-hidden="true">
        <svg className="working-orbit" viewBox="0 0 100 100" aria-hidden="true">
          <circle cx="50" cy="50" r="46" />
        </svg>
        <Seal hex="cohold-working" size={88} turning className="busy" />
      </div>
      <p className="working-what">{what}</p>
      {detail ? <p className="working-detail">{detail}</p> : null}
    </div>
  );
}
