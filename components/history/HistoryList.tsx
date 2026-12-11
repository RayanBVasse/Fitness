import Link from "next/link";
import { MonthCard } from "@/components/history/MonthCard";
import { LANE_GUTTER, MonthLanes } from "@/components/history/MonthLanes";
import { londonToday, longDate } from "@/lib/time";
import type { Exercise, MuscleGroup, MuscleRegion } from "@/lib/types";
import type { HistoryData, SessionDigest } from "@/lib/queries";
import {
  METRIC_LANES,
  UNASSIGNED,
  buildHistoryDays,
  buildLanes,
  laneCeilings,
} from "@/lib/historyLanes";

/**
 * History at two depths.
 *
 * Collapsed, a month is its strip of days: one hue in three steps by the
 * heaviest load touched, which read down a year says where the training was
 * dense and where it thinned out. Two steps were useless here -- 47.5 kg
 * appears in almost every snatch session, so a "heavy = 47.5 kg+" rule
 * painted nearly every day the same. The break that carries information is
 * 50 kg, the load actually being contested. Disciplines are never colour.
 *
 * Expanded, the month is its lanes: load and reported scales on one axis of
 * days, which is how one month is actually studied. The provenance sentence
 * every imported session carries is stated once at the top rather than on
 * each of them.
 */

/** Steps for the month strip, in kilograms. */
const WORKING_KG = 47.5;
const CONTESTED_KG = 50;

/**
 * Regions with no lane of their own.
 *
 * Shoulders and core were never one of the splits trained to; the region
 * exists so that every muscle group has a home, not because a shoulders day
 * happens. Its work is not folded into another lane -- a lateral raise is
 * not chest volume -- so the footnote says when a month put work there.
 */
const UNLANED_REGIONS = new Set(["shoulders_core"]);

type Props = {
  sessions: SessionDigest[];
  /** Dates explicitly marked as rest, as opposed to simply never logged. */
  restDays: string[];
  reconstructedCount: number;
  heavyThresholdKg?: number | null;
  /** The rows the lanes are counted from. */
  laneRows: HistoryData["laneRows"];
  exercises: Exercise[];
  muscleGroups: MuscleGroup[];
  regions: MuscleRegion[];
};

export function HistoryList({
  sessions,
  restDays,
  reconstructedCount,
  laneRows,
  exercises,
  muscleGroups,
  regions,
}: Props) {
  const months = groupByMonth(sessions);
  const rested = new Set(restDays);
  const first = sessions.at(-1);
  const last = sessions.at(0);
  const today = londonToday();

  // Every calendar day the record spans, counted once. The lanes are sliced
  // out of this per month, and the ceilings come from all of it: a lane
  // scaled inside its own month would draw a quiet month as a busy one.
  const allDates = months.flatMap(({ key, days }) =>
    Array.from({ length: days }, (_, i) => `${key}-${pad(i + 1)}`),
  );
  const laneDays = buildHistoryDays({
    dates: allDates,
    sessions: sessions.map((session) => ({ id: session.id, date: session.date })),
    restDays,
    snatch: laneRows.snatch,
    sets: laneRows.sets,
    metrics: laneRows.metrics,
    exercises,
    muscleGroups,
    regions,
  });
  const ceilings = laneCeilings(laneDays, regions);
  const laned = regions.filter((region) => !UNLANED_REGIONS.has(region.slug));

  return (
    // The gutter the lane names sit in, and the strip of days is indented
    // to. A phone cannot spare 102px of a month, so it gets less there.
    <div className="space-y-4 pt-5 [--lane-gutter:68px] sm:[--lane-gutter:102px]">
      <header>
        <h1 className="text-2xl font-bold leading-tight">History</h1>
        {first && last ? (
          <p className="text-sm text-text-dim">
            {sessions.length} sessions &middot; {shortDate(first.date)} &ndash;{" "}
            {shortDate(last.date)}
          </p>
        ) : null}
      </header>

      {reconstructedCount > 0 ? (
        <p className="rounded-[var(--radius)] border border-dashed border-border px-3 py-2 text-[12px] leading-snug text-text-dim">
          <span className="font-semibold">{reconstructedCount} of these are reconstructed</span>{" "}
          from earlier records. Times of day were not captured, and most gym locations are
          unknown. Counts are shown only where the source recorded them.
        </p>
      ) : null}

      {months.map(({ key, label, days, entries }, monthIndex) => {
        const monthRest = [...rested].filter((d) => d.startsWith(key)).length;
        const monthHeaviest = maxOf(entries.map((s) => s.heaviestStoodKg));
        const monthAttempts = sum(entries.map((s) => s.snatchAttempts));
        const monthStood = sum(entries.map((s) => s.snatchStood));

        // The whole calendar month, the days still to come included: the
        // current month is read as a frame filling up, so it keeps its full
        // width and the remainder stands hatched until it is lived.
        const monthDays = laneDays.filter((d) => d.date.startsWith(key));

        // A lane of nothing is dropped only where its absence says nothing:
        // a scale that went unreported, or exercises nobody gave a group. An
        // empty region lane stays, because a month that never touched the
        // back is exactly what the stack is for.
        const all = buildLanes(monthDays, laned, ceilings);
        const lanes = all.filter(
          (lane) => !(lane.empty && (lane.unit === "/10" || lane.key === `region:${UNASSIGNED}`)),
        );
        const unreported = METRIC_LANES.filter(
          ({ slug }) => all.find((lane) => lane.key === slug)?.empty,
        ).map(({ label: name }) => name.toLowerCase());
        const floors = monthDays.filter(
          (d) => d.snatch.partial || Object.values(d.regions).some((r) => r.partial),
        ).length;
        // Work that happened and is on no lane. Saying so is the price of
        // leaving the region out.
        const offLane = regions
          .filter((region) => UNLANED_REGIONS.has(region.slug))
          .filter((region) => monthDays.some((d) => (d.regions[region.slug]?.value ?? 0) > 0))
          .map((region) => region.name.toLowerCase());
        // Months reconstructed from the earlier records carry no loads or
        // attempt counts, so the lanes would be an empty frame. Those show
        // the strip alone, which says what it can: that a day was trained.
        const countable = lanes.some((lane) => lane.unit === "kg" && !lane.empty);

        // Day -> intensity step, from the heaviest load touched that day.
        const byDay = new Map<number, number>();
        for (const session of entries) {
          const day = Number(session.date.slice(8, 10));
          const load = session.heaviestStoodKg ?? session.heaviestAttemptedKg ?? 0;
          byDay.set(day, Math.max(byDay.get(day) ?? 0, load));
        }

        const stats =
          `${entries.length} session${entries.length === 1 ? "" : "s"}` +
          (monthRest > 0 ? ` \u00b7 ${monthRest} rest` : "") +
          (monthHeaviest !== null ? ` \u00b7 best ${trim(monthHeaviest)} kg` : "") +
          (monthAttempts > 0 ? ` \u00b7 ${monthStood}/${monthAttempts} stood` : "");

        return (
          <MonthCard
            key={key}
            label={label}
            stats={stats}
            defaultOpen={monthIndex === 0}
            strip={
              // Indented to where the lanes begin, so a day's cell stands over
              // its own readings. The gutter is empty while the month is
              // collapsed, which keeps every month's strip on one left edge.
              <div style={{ marginLeft: LANE_GUTTER }}>
                {/* One cell per calendar day: where the training actually fell. */}
                <div className="flex gap-[2px]" role="img" aria-label={`Training days in ${label}`}>
                  {Array.from({ length: days }, (_, i) => i + 1).map((day) => {
                    const load = byDay.get(day);
                    const isRest = load === undefined && rested.has(`${key}-${pad(day)}`);
                    return (
                      // Every day is reachable, including ones with nothing on
                      // them: an unrecorded rest day has no row anywhere else.
                      <Link
                        key={day}
                        href={`/day/${key}-${pad(day)}`}
                        title={`${day} ${label} \u2014 ${isRest ? "rest day (recorded)" : describeDay(load)}`}
                        className="flex h-5 flex-1 items-center justify-center rounded-[2px]"
                        style={{ background: stepFor(load) }}
                      >
                        {/* A recorded rest day is marked, not coloured: an
                            unlogged day and a rest day must not look alike. */}
                        {isRest ? (
                          <span
                            aria-hidden
                            className="block h-[2px] w-1/2 rounded-full"
                            style={{ background: "var(--text-faint)" }}
                          />
                        ) : null}
                      </Link>
                    );
                  })}
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-text-faint">
                  <LegendSwatch background={stepFor(CONTESTED_KG)} label={`${trim(CONTESTED_KG)} kg+`} />
                  <LegendSwatch background={stepFor(WORKING_KG)} label={`${trim(WORKING_KG)} kg`} />
                  <LegendSwatch background={stepFor(1)} label="lighter" />
                  <LegendSwatch background={stepFor(undefined)} label="not logged" />
                  <span className="inline-flex items-center gap-1">
                    <span
                      aria-hidden
                      className="flex h-2 w-2 items-center justify-center rounded-[2px]"
                      style={{ background: stepFor(undefined) }}
                    >
                      <span className="block h-[1px] w-1/2" style={{ background: "var(--text-faint)" }} />
                    </span>
                    rest
                  </span>
                </div>
              </div>
            }
          >
            {countable ? (
              <>
                <MonthLanes
                  lanes={lanes}
                  days={monthDays}
                  label={label}
                  regions={laned}
                  today={today}
                />
                <p className="mt-1 text-[10px] leading-snug text-text-faint">
                  Each lane keeps its own scale, shared across every month. A line stops where
                  the day holds no record; a day on the baseline moved nothing, which is not the
                  same thing.
                  {floors > 0
                    ? ` A hollow point is a floor rather than a total: ${floors} day${floors === 1 ? "" : "s"} carried rows with no load or count.`
                    : ""}
                  {offLane.length > 0 ? ` Not plotted: ${offLane.join(", ")}.` : ""}
                  {unreported.length > 0 ? ` Not reported this month: ${unreported.join(", ")}.` : ""}
                </p>
              </>
            ) : (
              <p className="text-[10px] leading-snug text-text-faint">
                No loads or counts were recorded this month, so there is nothing to plot. The
                strip above still says which days were trained.
              </p>
            )}
          </MonthCard>
        );
      })}
    </div>
  );
}

function LegendSwatch({ background, label }: { background: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1">
      <span className="h-2 w-2 rounded-[2px]" style={{ background }} aria-hidden />
      {label}
    </span>
  );
}

/** One hue, light to dark, by the heaviest load touched that day. */
function stepFor(load: number | undefined): string {
  if (load === undefined) return "var(--surface-2)";
  if (load >= CONTESTED_KG) return "var(--accent)";
  if (load >= WORKING_KG) return "color-mix(in oklab, var(--accent) 62%, var(--surface-2))";
  return "color-mix(in oklab, var(--accent) 30%, var(--surface-2))";
}

function describeDay(load: number | undefined): string {
  if (load === undefined) return "rest";
  if (load === 0) return "trained, no snatch load recorded";
  return `heaviest ${trim(load)} kg`;
}

function groupByMonth(sessions: SessionDigest[]) {
  const months = new Map<string, SessionDigest[]>();
  for (const session of sessions) {
    const key = session.date.slice(0, 7);
    const bucket = months.get(key);
    if (bucket) bucket.push(session);
    else months.set(key, [session]);
  }
  return [...months.entries()].map(([key, entries]) => {
    const [year, month] = key.split("-").map(Number);
    return {
      key,
      label: new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric" }).format(
        new Date(Date.UTC(year, month - 1, 1)),
      ),
      days: new Date(Date.UTC(year, month, 0)).getUTCDate(),
      entries,
    };
  });
}

function shortDate(iso: string): string {
  return longDate(iso).replace(/(\d+) (\w+) (\d+)/, "$1 $2 $3");
}

function sum(values: number[]): number {
  return values.reduce<number>((total, value) => total + value, 0);
}

function maxOf(values: (number | null)[]): number | null {
  const present = values.filter((v): v is number => v !== null);
  return present.length ? Math.max(...present) : null;
}

function pad(day: number): string {
  return String(day).padStart(2, "0");
}

function trim(value: number): string {
  return String(Number(value));
}
