import type { Exercise, MuscleGroup, MuscleRegion } from "./types";

/**
 * One month, read as a stack of aligned series.
 *
 * The question this answers is "how much did I move, against how I rested and
 * how I felt" — which can only be read by putting the series on one axis of
 * days and looking down a column. So every lane here carries one value per
 * calendar day of the month, in the same order, and nothing is dropped for
 * being empty: a day with no value still occupies its column.
 *
 * Three states, and the difference between them is the whole point.
 *
 *   A number   — recorded. Zero is a number: a rest day moved no iron, and a
 *                training day that never touched the back moved none there.
 *   null       — not recorded. Unknown. The lane breaks across it and nothing
 *                is drawn, because a line joining the days either side would
 *                state a value for a day that holds none.
 *   partial    — recorded, and understated. Some rows on the day carried no
 *                load, rep or attempt count, so the figure is a floor rather
 *                than a total. Drawn, and marked as not whole.
 *
 * The partial case is not fussiness. `volume_load_kg` is a generated column
 * reading `coalesce(load,0) * coalesce(reps,0) * coalesce(sets,1)`, so a set
 * logged without a load arrives as 0 kg rather than as nothing, and summing
 * the column would quietly turn an unrecorded load into a light day. Every
 * figure here is recomputed from the parts for that reason.
 */

export type DayState = "trained" | "rest" | "none";

/** A figure that knows whether it is whole. */
export interface Reading {
  value: number | null;
  /** True where rows were left out for want of a number. */
  partial: boolean;
}

export interface HistoryDay {
  date: string;
  state: DayState;
  /** Σ weight × (stood + caught), counted full lifts. */
  snatch: Reading;
  /** Σ load × reps × sets, by muscle-region slug. */
  regions: Record<string, Reading>;
  /** Reported scales, by metric slug. Absent where nothing was reported. */
  metrics: Record<string, number>;
}

export interface SnatchRow {
  session_id: string;
  weight_kg: number | string | null;
  /** Generated: stood + caught, and null where attempts were never counted. */
  received_total: number | null;
  counts_as_full_lift: boolean;
}

export interface SetRow {
  session_id: string;
  exercise_id: number;
  load_kg: number | string | null;
  reps: number | null;
  sets_count: number;
}

export interface MetricRow {
  metric_date: string;
  metric: string;
  value_numeric: number | string | null;
}

export interface LaneInput {
  dates: string[];
  sessions: { id: string; date: string }[];
  restDays: string[];
  snatch: SnatchRow[];
  sets: SetRow[];
  metrics: MetricRow[];
  exercises: Exercise[];
  muscleGroups: MuscleGroup[];
  regions: MuscleRegion[];
}

/** Exercises whose muscle group belongs to no region, and those with none. */
export const UNASSIGNED = "unassigned";

/** The metric slugs the lanes read, for the query that fetches them. */
export const LANE_METRICS = ["fatigue", "soreness", "perceived_strength"];

const num = (v: number | string | null | undefined): number | null => {
  if (v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/**
 * Which region an exercise's work belongs to.
 *
 * Two hops, either of which can fail: an exercise may carry no muscle group,
 * and a group may sit in no region. Both land in `unassigned` rather than in
 * whichever region seems closest — a lane is a claim about what was trained,
 * and a guess in it is indistinguishable from a record.
 */
export function regionOfExercise(
  exercises: Exercise[],
  muscleGroups: MuscleGroup[],
  regions: MuscleRegion[],
): Map<number, string> {
  const slugOfGroup = new Map(muscleGroups.map((g) => [g.id, g.slug]));
  const regionOfGroup = new Map<string, string>();
  for (const region of regions) {
    for (const group of region.groups) regionOfGroup.set(group, region.slug);
  }
  const out = new Map<number, string>();
  for (const exercise of exercises) {
    const slug = exercise.muscle_group_id == null ? null : slugOfGroup.get(exercise.muscle_group_id);
    out.set(exercise.id, (slug && regionOfGroup.get(slug)) || UNASSIGNED);
  }
  return out;
}

export function buildHistoryDays(input: LaneInput): HistoryDay[] {
  const sessionDate = new Map(input.sessions.map((s) => [s.id, s.date]));
  const rested = new Set(input.restDays);
  const trained = new Set<string>();
  for (const session of input.sessions) trained.add(session.date);

  const regionOf = regionOfExercise(input.exercises, input.muscleGroups, input.regions);
  const regionSlugs = [...input.regions.map((r) => r.slug), UNASSIGNED];

  // --- snatch: weight x (stood + caught) ----------------------------------
  const snatchByDate = new Map<string, { total: number; known: number; unknown: number }>();
  for (const block of input.snatch) {
    // Pulls and bottom stands are not full lifts; the rest of the app counts
    // them nowhere else either.
    if (!block.counts_as_full_lift) continue;
    const date = sessionDate.get(block.session_id);
    if (!date) continue;
    const acc = snatchByDate.get(date) ?? { total: 0, known: 0, unknown: 0 };
    const weight = num(block.weight_kg);
    const received = block.received_total;
    if (weight === null || received === null) acc.unknown += 1;
    else {
      acc.total += weight * received;
      acc.known += 1;
    }
    snatchByDate.set(date, acc);
  }

  // --- hypertrophy: load x reps x sets, by region -------------------------
  const setsByDate = new Map<string, Map<string, { total: number; known: number; unknown: number }>>();
  for (const row of input.sets) {
    const date = sessionDate.get(row.session_id);
    if (!date) continue;
    const region = regionOf.get(row.exercise_id) ?? UNASSIGNED;
    const byRegion = setsByDate.get(date) ?? new Map();
    const acc = byRegion.get(region) ?? { total: 0, known: 0, unknown: 0 };
    const load = num(row.load_kg);
    // A drop set is iron moved. It is excluded from set counts, where it is
    // the tail of the set above it, and included here, where it is work.
    if (load === null || row.reps === null) acc.unknown += 1;
    else {
      acc.total += load * row.reps * row.sets_count;
      acc.known += 1;
    }
    byRegion.set(region, acc);
    setsByDate.set(date, byRegion);
  }

  // --- reported scales ----------------------------------------------------
  const metricsByDate = new Map<string, Record<string, number>>();
  for (const row of input.metrics) {
    const value = num(row.value_numeric);
    if (value === null) continue;
    const day = metricsByDate.get(row.metric_date) ?? {};
    day[row.metric] = value;
    metricsByDate.set(row.metric_date, day);
  }

  return input.dates.map((date) => {
    const state: DayState = trained.has(date) ? "trained" : rested.has(date) ? "rest" : "none";
    const metrics = metricsByDate.get(date) ?? {};

    // A day nobody recorded holds no figure of any kind. Its reported scales
    // can still exist — a check-in without a session is a record of the day.
    if (state === "none") {
      return {
        date,
        state,
        snatch: { value: null, partial: false },
        regions: Object.fromEntries(regionSlugs.map((s) => [s, { value: null, partial: false }])),
        metrics,
      };
    }

    const snatchAcc = snatchByDate.get(date);
    const snatch: Reading = !snatchAcc
      ? // Trained or rested, with no full-lift block on the day: no snatch was
        // done, which is a zero rather than an absence.
        { value: 0, partial: false }
      : snatchAcc.known === 0
        ? { value: null, partial: false }
        : { value: snatchAcc.total, partial: snatchAcc.unknown > 0 };

    const byRegion = setsByDate.get(date);
    const regions = Object.fromEntries(
      regionSlugs.map((slug) => {
        const acc = byRegion?.get(slug);
        if (!acc) return [slug, { value: 0, partial: false }];
        if (acc.known === 0) return [slug, { value: null, partial: false }];
        return [slug, { value: acc.total, partial: acc.unknown > 0 }];
      }),
    );

    return { date, state, snatch, regions, metrics };
  });
}

export interface Lane {
  key: string;
  label: string;
  unit: string;
  /** The largest recorded value, for the lane's own scale. */
  max: number;
  /** True where no day in the month carried a figure. */
  empty: boolean;
  points: { date: string; state: DayState; value: number | null; partial: boolean }[];
}

/** Scales that are read as reports rather than counted. */
export const METRIC_LANES: { slug: string; label: string }[] = [
  { slug: "fatigue", label: "Fatigue" },
  { slug: "soreness", label: "Soreness" },
  { slug: "perceived_strength", label: "Perceived strength" },
];

/**
 * The lanes for one month.
 *
 * `ceiling` is handed in rather than taken from the month, because a lane
 * scaled to its own month makes a quiet month look like a heavy one. Every
 * month is drawn against the same ceiling so their heights mean the same
 * thing.
 */
export function buildLanes(
  days: HistoryDay[],
  regions: MuscleRegion[],
  ceilings: Record<string, number>,
): Lane[] {
  const lane = (
    key: string,
    label: string,
    unit: string,
    read: (day: HistoryDay) => { value: number | null; partial: boolean },
  ): Lane => {
    const points = days.map((day) => ({ date: day.date, state: day.state, ...read(day) }));
    const values = points.map((p) => p.value).filter((v): v is number => v !== null);
    return {
      key,
      label,
      unit,
      max: Math.max(ceilings[key] ?? 0, ...values, 1),
      // A lane of nothing but zeroes is as empty as a lane of nulls: neither
      // is worth a row of its own.
      empty: values.every((v) => v === 0),
      points,
    };
  };

  return [
    lane("snatch", "Snatch", "kg", (d) => d.snatch),
    ...regions.map((r) =>
      lane(`region:${r.slug}`, r.name, "kg", (d) => d.regions[r.slug] ?? { value: null, partial: false }),
    ),
    lane(`region:${UNASSIGNED}`, "Region unrecorded", "kg", (d) => d.regions[UNASSIGNED] ?? { value: null, partial: false }),
    ...METRIC_LANES.map(({ slug, label }) =>
      lane(slug, label, "/10", (d) =>
        // A scale that was not reported is not a zero on it.
        slug in d.metrics ? { value: d.metrics[slug], partial: false } : { value: null, partial: false },
      ),
    ),
  ];
}

/** The largest value each lane reaches anywhere, so months share a scale. */
export function laneCeilings(days: HistoryDay[], regions: MuscleRegion[]): Record<string, number> {
  const out: Record<string, number> = {};
  const note = (key: string, value: number | null) => {
    if (value === null) return;
    out[key] = Math.max(out[key] ?? 0, value);
  };
  for (const day of days) {
    note("snatch", day.snatch.value);
    for (const region of [...regions.map((r) => r.slug), UNASSIGNED]) {
      note(`region:${region}`, day.regions[region]?.value ?? null);
    }
    for (const { slug } of METRIC_LANES) note(slug, slug in day.metrics ? day.metrics[slug] : null);
  }
  return out;
}
