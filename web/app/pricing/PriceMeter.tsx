"use client";

/**
 * The price that doesn't move: drag a venture's owners and what it has raised, and watch the
 * register fill while the price seal stays put. Owners only ever cross one line, at 25; money raised
 * never changes the price at all.
 */
import { useId, useState } from "react";
import { Seal } from "@/components/Seal";
import { OPEN_OWNERS, PILOT_ENDS, planFor, usd, yearlyFor } from "@/lib/pricing";

const MAX_OWNERS = 500;
const RAISES = [0, 50_000, 250_000, 500_000, 1_000_000, 2_500_000, 5_000_000, 10_000_000];

export function PriceMeter() {
  const [owners, setOwners] = useState(12);
  const [raiseAt, setRaiseAt] = useState(2);
  const raised = RAISES[raiseAt] ?? 0;
  const plan = planFor(owners);
  const yearly = yearlyFor(owners);
  const ownersId = useId();
  const raiseId = useId();
  const perOwner = yearly / owners;
  return (
    <div className="pr-meter">
      <div className="pr-venture">
        <p className="label">Your venture</p>
        <div className="pr-field">
          <label htmlFor={ownersId}>
            Owners <b className="num">{owners}</b>
          </label>
          <input
            id={ownersId}
            type="range"
            min={2}
            max={MAX_OWNERS}
            value={owners}
            onChange={(e) => setOwners(Number(e.target.value))}
          />
        </div>
        <div className="pr-field">
          <label htmlFor={raiseId}>
            Raised so far <b className="num">{usd(raised)}</b>
          </label>
          <input
            id={raiseId}
            type="range"
            min={0}
            max={RAISES.length - 1}
            value={raiseAt}
            aria-valuetext={usd(raised)}
            onChange={(e) => setRaiseAt(Number(e.target.value))}
          />
        </div>
        {/* One dot per owner, up to 500: the first 25 in the ink of Open, the rest in brass. */}
        <div className="pr-dots" aria-hidden="true">
          {Array.from({ length: MAX_OWNERS }, (_, i) => (
            <i
              // biome-ignore lint/suspicious/noArrayIndexKey: a fixed grid of places
              key={i}
              className={i < owners ? (i < OPEN_OWNERS ? "on" : "on more") : undefined}
            />
          ))}
        </div>
        <p className="pr-legend small muted">
          <span>
            <i className="on" /> the first {OPEN_OWNERS} owners
          </span>
          <span>
            <i className="on more" /> every owner after
          </span>
        </p>
      </div>

      <div className="pr-price" aria-live="polite">
        <div className="pr-seal">
          <Seal hex="c0401d9900000000000000000000000000000000000000000000000000000990" size={220} />
          <div className="pr-seal-in">
            <span className="pr-tier">{plan === "open" ? "Open" : "Register"}</span>
            <span className="pr-amount num">{usd(yearly)}</span>
            <span className="pr-per">a year, after the pilot</span>
          </div>
        </div>
        <ul className="pr-says">
          <li>
            {plan === "open"
              ? `Up to ${OPEN_OWNERS} owners, Cohold is free.`
              : `From ${OPEN_OWNERS + 1} owners to ${MAX_OWNERS} and beyond, one flat price. Here that is ${usd(perOwner)} per owner a year, and it falls with every owner you add.`}
          </li>
          <li>
            {raised === 0
              ? "Raise nothing or millions: the price stays where it is."
              : `${usd(raised)} raised, and the price hasn't moved. Cohold never takes a cut.`}
          </li>
          <li className="pr-pilot">
            <span className="stamp seal">Today: $0</span> Everything is free until {PILOT_ENDS}.
          </li>
        </ul>
      </div>
    </div>
  );
}
