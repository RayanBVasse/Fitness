"use client";

import { SectionTitle } from "@/components/ui";
import type { ProgressData } from "@/lib/queries";

/**
 * Every attempt at a load, sorted into what the record can say about it.
 *
 * One bar per load, parts of a whole, with a 2px gap between segments so
 * adjacent fills are separated by surface rather than by hue alone. Four
 * classes and a legend; the figures are repeated as text beneath, because a
 * stacked bar is for the shape and a number is for the number.
 *
 * WHAT THIS DELIBERATELY CANNOT SHOW
 *
 * A catch you chose not to stand and a stand that failed are the same row.
 * The outcome enum records what happened, not what was intended, so the two
 * live together in "caught, not stood". Drawing them as separate colours
 * would make an inference look like a reading, and on a method built around
 * deliberate catch-only work that is the inference most worth refusing.
 *
 * Drops sit outside the bar. The column overlaps caught-not-stood by
 * design — a lift can be caught and then dropped — so adding it would count
 * that lift twice.
 */

const CLASSES = [
  { key: "stood", label: "Stood", colour: "var(--oc-stood)" },
  { key: "received_not_stood", label: "Caught, not stood", colour: "var(--oc-caught)" },
  { key: "missed", label: "Not received", colour: "var(--oc-missed)" },
  { key: "unclassified", label: "Not broken down", colour: "var(--border)" },
] as const;

/** The loads the objective is about, shown even when thinly worked. */
const PRIORITY_LOADS = [45, 47.5, 50];

export function SnatchOutcomes({ data }: { data: ProgressData }) {
  const rows = data.snatchOutcomes.filter(
    (r) => r.attempts > 0 && (r.attempts >= 3 || PRIORITY_LOADS.includes(r.load_kg)),
  );
  if (rows.length === 0) return null;

  const widest = Math.max(...rows.map((r) => r.attempts));
  const anyUnclassified = rows.some((r) => r.unclassified > 0);
  const anyDropped = rows.some((r) => r.dropped > 0);

  return (
    <>
      <SectionTitle aside="logged lifts only">How each attempt ended</SectionTitle>

      <div className="mb-2 flex flex-wrap gap-x-3 gap-y-1">
        {CLASSES.map((c) => (
          <span key={c.key} className="flex items-center gap-1.5 text-[11px] text-text-dim">
            <span
              className="h-2.5 w-2.5 rounded-sm"
              style={{ background: c.colour }}
              aria-hidden
            />
            {c.label}
          </span>
        ))}
      </div>

      <ul className="space-y-2">
        {rows.map((row) => {
          const received = row.stood + row.received_not_stood;
          return (
            <li key={row.load_kg}>
              <div className="flex items-baseline justify-between gap-2">
                <span className="tnum text-sm font-semibold">{row.load_kg} kg</span>
                <span className="tnum text-[11px] text-text-dim">
                  {row.attempts} attempt{row.attempts === 1 ? "" : "s"}
                  {row.dropped > 0 ? ` · ${row.dropped} dropped` : ""}
                </span>
              </div>

              <div
                className="mt-1 flex h-3 w-full gap-[2px] overflow-hidden rounded-sm"
                style={{ background: "var(--surface-2)" }}
                role="img"
                aria-label={
                  `${row.load_kg} kg: ${row.stood} stood, ` +
                  `${row.received_not_stood} caught and not stood, ` +
                  `${row.missed} not received, ${row.unclassified} not broken down, ` +
                  `of ${row.attempts} attempts.`
                }
              >
                {CLASSES.map((c) => {
                  const value = row[c.key];
                  if (value === 0) return null;
                  return (
                    <span
                      key={c.key}
                      style={{
                        width: `${(100 * value) / widest}%`,
                        background: c.colour,
                      }}
                    />
                  );
                })}
              </div>

              <p className="tnum mt-1 text-[11px] leading-snug text-text-dim">
                {row.stood} stood · {row.received_not_stood} caught, not stood ·{" "}
                {row.missed} not received
                {row.unclassified > 0 ? ` · ${row.unclassified} not broken down` : ""}
                {/* Receiving and standing are different capabilities, and
                    this is the figure the method is actually about. */}
                {received > 0 ? (
                  <span className="text-text-faint">
                    {" "}
                    · received {received} of {row.attempts}
                  </span>
                ) : null}
              </p>
            </li>
          );
        })}
      </ul>

      <div className="mt-3 space-y-1 border-t border-border pt-2 text-[11px] leading-snug text-text-faint">
        <p>
          A catch you chose not to stand and a stand that failed are the same record. The
          outcome recorded is what happened, not what was intended, so both are
          &ldquo;caught, not stood&rdquo; and this screen will not guess between them.
        </p>
        {anyDropped ? (
          <p>
            Drops are counted beside the bar, never in it: the field overlaps caught-not-stood,
            so a lift caught and then dropped would otherwise appear twice.
          </p>
        ) : null}
        {anyUnclassified ? (
          <p>
            &ldquo;Not broken down&rdquo; is attempts a block recorded as a total without
            saying how they went. Not failures.
          </p>
        ) : null}
      </div>
    </>
  );
}
