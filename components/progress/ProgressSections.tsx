import { DailyTrack } from "@/components/progress/DailyTrack";
import { HypertrophyDrill, SubjectNotes } from "@/components/progress/HypertrophyDrill";
import { MuscleGroupTrack } from "@/components/progress/MuscleGroupTrack";
import { QualityDots } from "@/components/progress/QualityDots";
import { SnatchOutcomes } from "@/components/progress/SnatchOutcomes";
import { WeeklyBars } from "@/components/progress/WeeklyBars";
import {
  Card,
  InsufficientData,
  MIN_ATTEMPTS_FOR_RATE,
  SectionTitle,
  mgColour,
  wsColour,
} from "@/components/ui";
import type { ProgressData } from "@/lib/queries";
import type { MuscleGroup, MuscleRegion } from "@/lib/types";

/**
 * What the training did, by week.
 *
 * Every figure is counted from rows at request time. Nothing is stored, so
 * nothing can drift from the data — the same reason the stand rates on this
 * screen replaced a frozen baseline.
 *
 * Rates are not plotted. A stand rate from two attempts and one from twenty
 * draw the same height, and a line through them reads as a trend that is
 * mostly noise. The bars are attempts, with the stood portion filled: the
 * volume and the outcome in one mark, neither implying the other.
 */

/** "1 attempt" / "12 attempts" / "no attempts". Null is not zero elsewhere;
 *  here the count is derived from rows, so zero really is none. */
function plural(n: number, noun: string): string {
  if (n === 0) return `no ${noun}s`;
  return `${n} ${noun}${n === 1 ? "" : "s"}`;
}

/**
 * Which hue family each muscle belongs to. The palette is built family-first
 * — every leg is a green, every back muscle a blue — so two muscles can be
 * different tokens and still the same colour to look at.
 */
const FAMILY: Record<string, string> = {
  chest: "red", shoulders: "red", triceps: "red",
  mid_back: "blue", lats: "blue", biceps: "blue",
  quads: "green", hamstrings: "green", glutes: "green", calves: "green",
  core: "yellow",
};

export function SnatchProgress({ data }: { data: ProgressData }) {
  const hue = wsColour("snatch");
  // The loads worth a chart each: the ones actually worked in the window.
  const loads = data.snatchByLoad
    .filter((l) => l.points.reduce((t, p) => t + p.attempts, 0) >= 3)
    .slice(-4);

  // Loads that have at least one rating. A load worked all month and never
  // rated gets no chart rather than an empty one: the absence belongs in the
  // footnote, not in a row of blank axes.
  const rated = data.snatchQuality.filter((q) => q.rated > 0);

  const totals = loads.map((l) => ({
    load: l.load_kg,
    attempts: l.points.reduce((t, p) => t + p.attempts, 0),
    stood: l.points.reduce((t, p) => t + p.stood, 0),
  }));

  return (
    <Card
      style={{
        borderColor: `color-mix(in oklab, ${hue} 35%, var(--border))`,
        boxShadow: `inset 0 3px 0 ${hue}`,
      }}
    >
      <SectionTitle tone={hue} aside={plural(data.counts.snatchAttempts, "attempt")}>
        Snatch
      </SectionTitle>

      {/* Before the per-load charts, because how an attempt ended is the
          prior question: a stand rate is a reading of this. */}
      <div className="mb-4">
        <SnatchOutcomes data={data} />
      </div>

      {loads.length === 0 ? (
        <InsufficientData reason="No substantiated full lifts in this window. A block counts only when it recorded both attempts and stands." />
      ) : (
        <div className="space-y-4">
          {loads.map((l) => (
              <WeeklyBars
                key={l.load_kg}
                title={`${l.load_kg} kg`}
                hue={hue}
                partLabel="stood"
                unit="count"
                bars={l.points.map((p) => ({
                  week: p.week,
                  value: p.attempts,
                  part: p.stood,
                }))}
              />
          ))}

          <div className="grid grid-cols-2 gap-2 border-t border-border pt-3">
            {totals.map((t) => (
              <div key={t.load}>
                <div className="text-[10px] uppercase tracking-wide text-text-dim">
                  {t.load} kg
                </div>
                <div className="tnum text-lg font-semibold leading-tight">
                  {t.stood}/{t.attempts}
                </div>
                <div className="text-[10px] text-text-dim">
                  {t.attempts >= MIN_ATTEMPTS_FOR_RATE
                    ? `${Math.round((100 * t.stood) / t.attempts)}% stood`
                    : `too few for a rate`}
                </div>
              </div>
            ))}
          </div>

          <WeeklyBars
            title="Bar lifted"
            hue={hue}
            partLabel="working"
            unit="kg"
            bars={data.snatchTonnage.map((t) => ({
              week: t.week,
              value: t.working + t.warmup,
              part: t.working,
            }))}
          />
          <p className="text-[11px] leading-snug text-text-dim">
            The filled part is working weight; the rest is warm-up, and only where a block was
            flagged as one. Pulls and bottom stands carry tonnage but never appear in a stand
            count.{" "}
            {data.imported.snatchAttempts > 0
              ? `Every chart above counts logged lifts only: ${data.imported.snatchAttempts} reconstructed attempts are left out, and appear in the by-load table below, which keeps them apart.`
              : "Every chart above counts logged lifts only."}
          </p>

          {/* Quality against load: whether the lighter lifts are becoming
              smooth while the heavy ones stay variable. This is the one
              reading that shows development without a new best lift, so it
              is its own section rather than a note under the rates. */}
          {rated.length > 0 ? (
            <div className="space-y-3 border-t border-border pt-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-text-dim">
                Technical quality by load
              </p>
              {rated.map((q) => (
                <QualityDots
                  key={q.load_kg}
                  title={`${q.load_kg} kg`}
                  hue={hue}
                  weeks={q.points}
                  blocks={q.blocks}
                  rated={q.rated}
                />
              ))}
              <p className="text-[11px] leading-snug text-text-dim">
                Every rating, never averaged: the middle of three opinions is not a
                measurement. Read the dots gathering rather than rising — 7, 7, 7 and 4, 7, 10
                share an average and only one of them is consolidation. Full lifts you logged
                yourself; warm-ups and other variations are not mixed in.
                {data.snatchQualityImported > 0
                  ? ` ${data.snatchQualityImported} rated block${
                      data.snatchQualityImported === 1 ? "" : "s"
                    } from the imported reconstruction ${
                      data.snatchQualityImported === 1 ? "is" : "are"
                    } left out.`
                  : ""}
              </p>
            </div>
          ) : null}
        </div>
      )}
    </Card>
  );
}

export function HypertrophyProgress({
  data,
  regions,
  muscleGroups,
}: {
  data: ProgressData;
  regions: MuscleRegion[];
  muscleGroups: MuscleGroup[];
}) {
  const hue = wsColour("hypertrophy");
  const weeks = data.setsByGroup;

  // One chart per region, each a single hue. Stacking these would put a red
  // segment against a green one, which a deutan reader cannot separate.
  //
  // The hue is the first of the region's muscles whose FAMILY no earlier
  // region has taken. Chest and shoulders are both reds, so picking each
  // region's first muscle gave Chest & biceps and Shoulders & core the same
  // colour — two charts that look like the same thing.
  const takenFamilies = new Set<string>();
  const perRegion = regions
    .map((region) => {
      const slug =
        region.groups.find((g) => !takenFamilies.has(FAMILY[g] ?? g)) ?? region.groups[0];
      takenFamilies.add(FAMILY[slug] ?? slug);
      return {
        region,
        hue: mgColour(slug),
        bars: weeks.map((w) => ({
          week: w.week,
          value: region.groups.reduce((t, g) => t + (w.groups[g] ?? 0), 0),
        })),
      };
    })
    .filter((r) => r.bars.some((b) => b.value > 0));

  return (
    <Card
      style={{
        borderColor: `color-mix(in oklab, ${hue} 35%, var(--border))`,
        boxShadow: `inset 0 3px 0 ${hue}`,
      }}
    >
      <SectionTitle tone={hue} aside={plural(data.counts.hypertrophySets, "set")}>
        Hypertrophy
      </SectionTitle>

      {weeks.length === 0 ? (
        <InsufficientData reason="No sets logged in this window." />
      ) : (
        <div className="space-y-4">
          <WeeklyBars
            title="Volume load"
            hue={hue}
            unit="kg"
            bars={data.volumeByWeek}
          />

          <div className="space-y-3 border-t border-border pt-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-text-dim">
              Sets per week
            </p>
            {perRegion.map(({ region, hue: regionHue, bars }) => (
              <WeeklyBars
                key={region.slug}
                title={region.name}
                hue={regionHue}
                unit="sets"
                bars={bars}
              />
            ))}

            {/* A region's bar is the sum of its muscles, which is the right
                shape for "how much back work" and the wrong one for "which".
                This is the same weeks taken apart. */}
            <MuscleGroupTrack data={data} regions={regions} muscleGroups={muscleGroups} />
          </div>

          <p className="text-[11px] leading-snug text-text-dim">
            Volume load is weight × reps summed, a measure of work done and not of muscle
            gained. Loads are not comparable across gyms or machines, so a rise here can be a
            change of equipment.{" "}
            {data.imported.hypertrophySets > 0
              ? `These weeks count logged sets only; ${data.imported.hypertrophySets} reconstructed sets are left out of them and still listed, marked, under the exercise below.`
              : "These weeks count logged sets only."}
          </p>

          {/* Where that caveat gets answered: the same totals, taken apart by
              muscle and by the machine they were lifted on. */}
          <HypertrophyDrill
            regions={regions}
            muscleGroups={muscleGroups}
            detail={data.hypertrophyDetail}
          />
        </div>
      )}
    </Card>
  );
}

export function CalisthenicsProgress({ data }: { data: ProgressData }) {
  const hue = wsColour("calisthenics");
  const skills = data.skills.filter((s) => s.attempts > 0);
  // More than one week of records: enough for the shape of it to mean
  // something. The rest keep their summary line below.
  const tracked = skills.filter((s) => s.weeks.length > 1);

  return (
    <Card
      style={{
        borderColor: `color-mix(in oklab, ${hue} 35%, var(--border))`,
        boxShadow: `inset 0 3px 0 ${hue}`,
      }}
    >
      <SectionTitle tone={hue} aside={plural(data.counts.calisthenicsAttempts, "attempt")}>
        Calisthenics
      </SectionTitle>

      {skills.length === 0 ? (
        <InsufficientData reason="No skill attempts in this window." />
      ) : (
        <>
          {/* Consistency is the measurement, so the ones with more than one
              week get a chart and the rest stay a line. A variation worked
              once has a result, not a trend, and drawing it as one would
              make a single good day look like a direction. */}
          {tracked.length > 0 ? (
            <div className="mb-3 space-y-4">
              {tracked.map((s) => (
                <div key={`${s.variation}-${s.assistance ?? ""}`}>
                  <WeeklyBars
                    title={s.assistance ? `${s.variation} · ${s.assistance}` : s.variation}
                    hue={hue}
                    partLabel="successful"
                    unit="count"
                    bars={s.weeks.map((w) => ({
                      week: w.week,
                      value: w.attempts,
                      part: w.successes,
                    }))}
                  />
                  {s.holdWeeks.length > 1 ? (
                    <div className="mt-2">
                      <WeeklyBars
                        title={`Longest hold${
                          s.minHoldSeconds == null ? "" : ` · bar ${s.minHoldSeconds}s`
                        }`}
                        hue={hue}
                        unit="sec"
                        bars={s.holdWeeks.map((w) => ({ week: w.week, value: w.seconds }))}
                      />
                      <p className="mt-0.5 text-[10px] leading-snug text-text-faint">
                        Only weeks that timed a hold. A week of attempts nobody timed is not a
                        week of zero seconds.
                      </p>
                    </div>
                  ) : null}
                  {s.notes.length > 0 ? (
                    <div className="mt-2">
                      <SubjectNotes notes={s.notes} hue={hue} />
                    </div>
                  ) : null}
                </div>
              ))}
              <p className="text-[11px] leading-snug text-text-dim">
                The filled part is the successful attempts. Repeatability is the point: one
                spectacular attempt in a week of twelve is a different report from nine out of
                twelve, and a success rate alone would not tell them apart.
              </p>
            </div>
          ) : null}

          <ul className="space-y-1.5">
            {skills.map((s) => (
              <li
                key={`${s.variation}-${s.assistance ?? ""}`}
                className="flex items-baseline gap-2 rounded-[var(--radius)] px-2 py-1.5"
                style={{ background: `color-mix(in oklab, ${hue} 6%, var(--surface-2))` }}
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{s.variation}</span>
                  <span className="text-[10px] text-text-dim">
                    {s.skill}
                    {s.difficulty != null ? ` · level ${s.difficulty}` : ""}
                    {s.assistance ? ` · ${s.assistance}` : ""}
                    {s.basis !== "attempt" ? " · from block totals" : ""}
                  </span>
                  {/* Completing a movement and controlling it are different
                      things, and the denominator is the attempts that said
                      so — an unticked box is not an uncontrolled rep. */}
                  {s.control.ascent.recorded > 0 || s.control.descent.recorded > 0 ? (
                    <span className="tnum block text-[10px] text-text-faint">
                      {s.control.ascent.recorded > 0
                        ? `up controlled ${s.control.ascent.controlled}/${s.control.ascent.recorded}`
                        : null}
                      {s.control.ascent.recorded > 0 && s.control.descent.recorded > 0
                        ? " · "
                        : null}
                      {s.control.descent.recorded > 0
                        ? `down ${s.control.descent.controlled}/${s.control.descent.recorded}`
                        : null}
                      {s.control.ascent.recorded + s.control.descent.recorded < s.attempts * 2
                        ? " · rest not recorded"
                        : null}
                    </span>
                  ) : null}
                  {/* The ratings as given. A 1-10 judgement has no mean
                      worth reading, so the spread is what is shown. */}
                  {s.quality.length > 0 ? (
                    <span className="tnum block text-[10px] text-text-faint">
                      quality{" "}
                      {s.quality.length === 1
                        ? s.quality[0]
                        : `${Math.min(...s.quality)}–${Math.max(...s.quality)}`}
                      {` across ${s.quality.length} rated`}
                    </span>
                  ) : null}
                </span>
                <span className="tnum shrink-0 text-right">
                  <span className="block text-sm font-semibold">
                    {s.successes}/{s.attempts}
                  </span>
                  <span className="block text-[10px] text-text-dim">
                    {s.bestHoldSeconds != null ? `longest ${s.bestHoldSeconds}s` : "no hold"}
                  </span>
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[11px] leading-snug text-text-dim">
            Per variation, never pooled. A banded push-up and a freestanding one are different
            capabilities that share a name, and one rate across them would describe neither.{" "}
            {data.imported.calisthenicsAttempts > 0
              ? `The charts count logged attempts only; ${data.imported.calisthenicsAttempts} reconstructed attempts stay in the totals, where the basis is named.`
              : "The charts count logged attempts only."}
          </p>
        </>
      )}
    </Card>
  );
}

/** How each daily dimension reads. Everything else is a 0-10 judgement. */
const UNITS: Record<string, string> = {
  sleep_duration: "h",
  steps: "",
};

/**
 * How recovered you reported being, day by day.
 *
 * Laid out side by side and nothing is correlated. Two tracks drawn near each
 * other invite a conclusion; saying they are exploratory is the least this
 * screen can do, and computing a coefficient from thirty subjective daily
 * judgements would be the most misleading thing on it.
 */
export function BodyProgress({ data }: { data: ProgressData }) {
  const { recovery } = data.body;
  if (recovery.length === 0) return null;

  const from = data.coveredFrom ?? data.from;

  return (
    <Card>
      <SectionTitle>Body</SectionTitle>

      <div className="space-y-4">
        {recovery.map((m) => (
          <DailyTrack
            key={m.slug}
            title={m.label}
            hue="var(--accent)"
            from={from}
            to={data.to}
            max={m.max}
            unit={UNITS[m.slug] ?? "/10"}
            points={m.days.map((d) => ({ date: d.date, value: d.value }))}
          />
        ))}
      </div>

      <p className="mt-3 text-[11px] leading-snug text-text-dim">
        Reported, not measured, and shown side by side rather than against each other. Reading
        a pattern across these is worth doing; a cause is not available from thirty daily
        judgements, and nothing here computes one.
      </p>
    </Card>
  );
}
