import type { WeekFacts, WeekSet, WeekSnatchBlock } from "../weekFacts";
import { MIN_ATTEMPTS_FOR_RATE } from "./weekAnalysis";

/**
 * The same measures over 7, 28 and 56 days, and over matched weekdays.
 *
 * This computes and does not conclude. It produces counts and the windows
 * they were counted over; whether a change means anything is a question for
 * the layer above, which has to answer it in front of the n.
 *
 * WHY MATCHED WEEKDAYS
 *
 * Training is not evenly distributed across a week — Mondays carry legs and
 * Fridays do not — so a 7-day window against the 28-day mean compares a
 * Monday's work with the average of every weekday. The last eight Mondays
 * compared with each other is the only like-for-like this record supports.
 *
 * WHAT IS DELIBERATELY ABSENT
 *
 * Nothing here knows about energy intake, because the app records none. A
 * falling bodyweight is a measurement; a calorie deficit is an inference
 * from it; "the deficit caused this" is a third thing again, and the engine
 * must not be able to slide between them. `bodyweightTrend` gives the first
 * and names it as what it is.
 */

export const WINDOWS = [7, 28, 56] as const;
export type WindowDays = (typeof WINDOWS)[number];

export interface WindowCount {
  days: WindowDays;
  from: string;
  to: string;
  /** Days in the window that hold any record. The denominator for a rate. */
  daysWithRecords: number;
  workingSets: number;
  snatchAttempts: number;
  snatchStood: number;
  skillAttempts: number;
  skillSuccesses: number;
  /** Per muscle group slug. Absent means none, which is not a zero target. */
  setsByGroup: Record<string, number>;
}

export interface WeekdayCell {
  /** 1 = Monday, as ISO has it. */
  weekday: number;
  date: string;
  workingSets: number;
  snatchAttempts: number;
  snatchStood: number;
  /** Null where the day holds no record at all, which is not a zero. */
  recorded: boolean;
}

export interface BodyweightTrend {
  /** Readings in the window, oldest first. Never interpolated. */
  points: { date: string; value: number }[];
  /**
   * First to last, in kg. Not a rate of loss, not a deficit, and not a
   * cause of anything: two readings a fortnight apart differ for reasons
   * including when each was taken.
   */
  change: number | null;
  spanDays: number | null;
}

const day = 86400000;
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const isoWeekday = (date: string) => ((new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7) + 1;

/** Working sets only. A drop is the tail of the set above it. */
const working = (sets: WeekSet[]) => sets.filter((s) => !s.is_drop);

/** Pulls, drills and warm-ups are not snatches. */
const fullLifts = (blocks: WeekSnatchBlock[]) =>
  blocks.filter((b) => b.counts_as_full_lift && !b.is_warmup);

/**
 * One window's counts, from facts already read over at least that span.
 *
 * `groupOf` is the caller's map from exercise id to muscle group slug — the
 * same map Progress uses, keyed the same way, so a set lands under the same
 * muscle on both sides.
 */
export function countWindow(
  facts: WeekFacts,
  to: string,
  days: WindowDays,
  groupOf: Map<number, string>,
): WindowCount {
  const from = iso(Date.parse(to) - (days - 1) * day);
  const within = (date: string) => date >= from && date <= to;

  const sets = working(facts.hypertrophySets).filter((s) => within(s.date));
  const blocks = fullLifts(facts.snatchBlocks).filter((b) => within(b.session_date));

  const setsByGroup: Record<string, number> = {};
  for (const s of sets) {
    const slug = groupOf.get(s.exercise_id);
    if (!slug) continue;
    setsByGroup[slug] = (setsByGroup[slug] ?? 0) + s.sets_count;
  }

  const dates = new Set<string>();
  for (const s of sets) dates.add(s.date);
  for (const b of blocks) dates.add(b.session_date);
  for (const d of [...facts.trainedDays, ...facts.restDays]) if (within(d)) dates.add(d);

  return {
    days,
    from,
    to,
    daysWithRecords: dates.size,
    workingSets: sets.reduce((t, s) => t + s.sets_count, 0),
    snatchAttempts: blocks.reduce((t, b) => t + (b.attempts ?? 0), 0),
    snatchStood: blocks.reduce((t, b) => t + (b.full_stand_successes ?? 0), 0),
    skillAttempts: facts.calisthenics.reduce((t, s) => t + (s.attempts ?? 0), 0),
    skillSuccesses: facts.calisthenics.reduce((t, s) => t + (s.successes ?? 0), 0),
    setsByGroup,
  };
}

/**
 * The same weekday, back through the window.
 *
 * Returned newest first and including the days that hold nothing, because a
 * Monday nobody trained is the finding as often as a Monday that went badly,
 * and dropping it would close the gap in the series.
 */
export function matchedWeekday(
  facts: WeekFacts,
  to: string,
  weekday: number,
  occurrences = 8,
): WeekdayCell[] {
  const cells: WeekdayCell[] = [];
  const recorded = new Set([...facts.trainedDays, ...facts.restDays]);

  // Walk back from `to` to the most recent instance of that weekday.
  let cursor = Date.parse(to);
  while (isoWeekday(iso(cursor)) !== weekday) cursor -= day;

  for (let i = 0; i < occurrences; i += 1) {
    const date = iso(cursor - i * 7 * day);
    const sets = working(facts.hypertrophySets).filter((s) => s.date === date);
    const blocks = fullLifts(facts.snatchBlocks).filter((b) => b.session_date === date);

    cells.push({
      weekday,
      date,
      workingSets: sets.reduce((t, s) => t + s.sets_count, 0),
      snatchAttempts: blocks.reduce((t, b) => t + (b.attempts ?? 0), 0),
      snatchStood: blocks.reduce((t, b) => t + (b.full_stand_successes ?? 0), 0),
      recorded: recorded.has(date) || sets.length > 0 || blocks.length > 0,
    });
  }

  return cells;
}

/**
 * Bodyweight, as readings and a difference. Nothing more.
 *
 * The ticket asks the engine to account for a calorie deficit. The app
 * records no intake, so there is no deficit here to account for — there is
 * a bodyweight series, and the distance between that and a deficit is an
 * assumption nobody has written down. Naming the series honestly is the
 * whole of what this can contribute.
 */
export function bodyweightTrend(facts: WeekFacts, metric = "bodyweight"): BodyweightTrend {
  const points = facts.metrics.find((m) => m.metric === metric)?.points ?? [];
  if (points.length < 2) {
    return { points, change: null, spanDays: null };
  }
  const first = points[0];
  const last = points[points.length - 1];
  return {
    points,
    change: Math.round((last.value - first.value) * 10) / 10,
    spanDays: Math.round((Date.parse(last.date) - Date.parse(first.date)) / day),
  };
}

/**
 * A stand rate, or the reason there is not one.
 *
 * The floor is the app's, and applies here for the reason it applies
 * everywhere: a rate off three attempts moves thirty points on the next lift.
 */
export function standRate(attempts: number, stood: number): number | null {
  return attempts >= MIN_ATTEMPTS_FOR_RATE
    ? Math.round((1000 * stood) / attempts) / 10
    : null;
}
