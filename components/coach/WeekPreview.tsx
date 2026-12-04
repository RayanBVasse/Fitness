"use client";

import { SectionTitle } from "@/components/ui";
import type { WeekAnalysis } from "@/lib/coach/weekAnalysis";

/**
 * What the engine sees, before anything is written about it.
 *
 * This exists so a week can be checked against the screen rather than against
 * a report that has already interpreted it. The first thing it answers is
 * whether the week is comparable at all: a set with no machine against it
 * cannot be matched to an earlier one, and a week of those produces a report
 * with nothing to say that would otherwise read as a quiet week.
 *
 * Nothing here is a verdict. Counts, comparisons and the gaps between them.
 */

const pct = (part: number, whole: number) => (whole > 0 ? Math.round((100 * part) / whole) : 0);

export function WeekPreview({ analysis }: { analysis: WeekAnalysis }) {
  const c = analysis.coverage;
  const unmatchable = c.hypertrophy.sets_without_machine;
  const trained = analysis.muscle_groups.filter((g) => g.working_sets > 0);
  const untouched = analysis.muscle_groups.filter((g) => g.working_sets === 0);

  return (
    <div className="mt-3 space-y-3 border-t border-border pt-3">
      <div>
        <SectionTitle aside={`${analysis.week_start} to ${analysis.week_end}`}>
          What the week holds
        </SectionTitle>
        <ul className="tnum space-y-1 text-[12px] leading-snug text-text-dim">
          <li>
            {c.days_with_records} day{c.days_with_records === 1 ? "" : "s"} with any record ·{" "}
            {c.snatch_blocks} snatch block{c.snatch_blocks === 1 ? "" : "s"} ·{" "}
            {c.hypertrophy.working_sets} working set
            {c.hypertrophy.working_sets === 1 ? "" : "s"} · {c.skill_variations} skill variation
            {c.skill_variations === 1 ? "" : "s"}
          </li>
          {c.imported_rows_excluded > 0 ? (
            <li style={{ color: "var(--text-faint)" }}>
              {c.imported_rows_excluded} reconstructed row
              {c.imported_rows_excluded === 1 ? "" : "s"} in this week, left out of every figure.
            </li>
          ) : null}
        </ul>
      </div>

      {/* The question the first real week has to answer. */}
      <div>
        <SectionTitle>Is it comparable?</SectionTitle>
        <ul className="tnum space-y-1 text-[12px] leading-snug">
          <li style={{ color: unmatchable > 0 ? "var(--missed)" : "var(--text-dim)" }}>
            {unmatchable} of {c.hypertrophy.working_sets} sets have no machine recorded
            {c.hypertrophy.working_sets > 0
              ? ` (${pct(unmatchable, c.hypertrophy.working_sets)}%)`
              : ""}
            . A load with no machine against it cannot be matched to an earlier one.
          </li>
          {c.hypertrophy.sets_without_load > 0 ? (
            <li style={{ color: "var(--missed)" }}>
              {c.hypertrophy.sets_without_load} set
              {c.hypertrophy.sets_without_load === 1 ? "" : "s"} recorded no load at all.
            </li>
          ) : null}
          <li style={{ color: "var(--text-dim)" }}>
            {c.hypertrophy.matched_setups} of {c.hypertrophy.setups} setup
            {c.hypertrophy.setups === 1 ? "" : "s"} worked this week have a comparable earlier
            observation.
          </li>
        </ul>
      </div>

      {analysis.snatch.by_load.length > 0 ? (
        <div>
          <SectionTitle aside={`${analysis.snatch.attempts} attempts, ${analysis.snatch.stood} stood`}>
            Snatch, by load
          </SectionTitle>
          <ul className="tnum space-y-1 text-[12px] leading-snug text-text-dim">
            {analysis.snatch.by_load.map((load) => (
              <li key={load.load_kg}>
                <strong>{load.load_kg} kg</strong> · {load.stood}/{load.attempts} stood
                {load.received_not_stood > 0 ? `, ${load.received_not_stood} caught` : ""}
                {load.stand_rate_pct === null ? (
                  <span style={{ color: "var(--text-faint)" }}> · too few for a rate</span>
                ) : (
                  <span> · {load.stand_rate_pct}%</span>
                )}
                {load.previous_week
                  ? ` · last week ${load.previous_week.stood}/${load.previous_week.attempts}`
                  : " · nothing at this load last week"}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {trained.length > 0 ? (
        <div>
          <SectionTitle>Trained this week</SectionTitle>
          <ul className="tnum space-y-1 text-[12px] leading-snug text-text-dim">
            {trained.map((g) => (
              <li key={g.slug}>
                <strong>{g.name}</strong> · {g.working_sets} sets over {g.exposures} day
                {g.exposures === 1 ? "" : "s"} · baseline {g.baseline.sets_per_week}/week ·{" "}
                {g.matched.length > 0 ? (
                  <>
                    {g.matched.length} matched:{" "}
                    {g.matched
                      .map(
                        (m) =>
                          `${m.exercise} ${m.now.load_kg}kg×${m.now.reps} vs ${m.before.load_kg}kg×${m.before.reps} on ${m.before.date}`,
                      )
                      .join("; ")}
                  </>
                ) : (
                  <span style={{ color: "var(--text-faint)" }}>nothing comparable</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {untouched.length > 0 ? (
        <div>
          <SectionTitle aside="not a verdict">Nothing recorded</SectionTitle>
          <p className="text-[12px] leading-snug text-text-dim">
            {untouched
              .map(
                (g) =>
                  `${g.name}${
                    g.days_since_last_exposure === null
                      ? " (never)"
                      : ` (${g.days_since_last_exposure}d)`
                  }`,
              )
              .join(" · ")}
          </p>
        </div>
      ) : null}

      {analysis.neglect.length > 0 ? (
        <div>
          <SectionTitle tone="var(--missed)" aside="measured against your own history">
            Below the established pattern
          </SectionTitle>
          <ul className="tnum space-y-1 text-[12px] leading-snug">
            {analysis.neglect.map((n) => (
              <li key={n.slug}>
                <strong>{n.name}</strong> · {n.working_sets} sets against a baseline of{" "}
                {n.baseline_sets_per_week}/week
                {n.days_since_last_exposure !== null
                  ? ` · ${n.days_since_last_exposure} days since the last one`
                  : " · no exposure on record"}
              </li>
            ))}
          </ul>
          <p className="mt-1 text-[11px] leading-snug text-text-faint">
            A flag is a question. Whether it was deferred, replaced or simply missed is not in
            these rows.
          </p>
        </div>
      ) : null}
    </div>
  );
}
