import type { WeekFacts, WeekSet, WeekSkill, WeekSnatchBlock } from "../weekFacts";

/**
 * The week, compared with the weeks before it.
 *
 * This computes and does not conclude. It produces the arithmetic a verdict
 * would rest on — exposures, matched loads, shortfalls against an established
 * pattern — and leaves "improved", "maintained" and "declined" to whoever
 * writes the report, because those words mean "meaningfully" and no threshold
 * in here knows what that is.
 *
 * It does determine one verdict: INSUFFICIENT. That is not a judgement about
 * training, it is a fact about the record — no comparable observation, or too
 * few attempts to state a rate — and leaving it to prose would let a week with
 * nothing in it read as a week that went quietly.
 *
 * Three windows, all derived by the same function that produces the weekly
 * brief, so there is one derivation of every figure rather than one per
 * reader: the week itself, the week before it, and the four weeks before that
 * as a baseline.
 */

/** Below this, a rate is not stated. The same floor the rest of the app keeps. */
export const MIN_ATTEMPTS_FOR_RATE = 8;

export interface Thresholds {
  /** A group at or below this share of its own baseline is a candidate. */
  neglect_shortfall: number;
  /** Never flag a group that was not an established part of the week. */
  neglect_min_baseline_sets: number;
  /** Or absent this long, whatever the baseline says. */
  neglect_absent_days: number;
  baseline_weeks: number;
}

/**
 * Conservative by default, and configurable: a settings row `coach_thresholds`
 * overrides any of these. Deliberately not a universal set target — "three
 * sets of everything a week" is a rule invented about a person rather than
 * read from them, and it would call a deliberately light week a failure.
 */
export const DEFAULT_THRESHOLDS: Thresholds = {
  neglect_shortfall: 0.5,
  neglect_min_baseline_sets: 3,
  neglect_absent_days: 10,
  baseline_weeks: 4,
};

export interface MatchedChange {
  /** Exercise, machine and gym. The only unit a load means the same on. */
  setup: string;
  exercise: string;
  machine: string | null;
  gym: string | null;
  now: { load_kg: number | null; reps: number | null; rir: number | null };
  before: { date: string; load_kg: number | null; reps: number | null; rir: number | null };
  load_delta: number | null;
  reps_delta: number | null;
}

export interface GroupAnalysis {
  slug: string;
  name: string;
  /** Days this week on which the group was trained at all. */
  exposures: number;
  exercises: string[];
  /** Drops excluded: a drop is the tail of the set above it, not a set. */
  working_sets: number;
  previous_week: { exposures: number; working_sets: number };
  baseline: { weeks: number; sets_per_week: number; exposures_per_week: number };
  days_since_last_exposure: number | null;
  matched: MatchedChange[];
  /** Set only where the record forces it. Null means the writer decides. */
  determined: "insufficient" | null;
  reason: string | null;
}

export interface NeglectFlag {
  slug: string;
  name: string;
  working_sets: number;
  baseline_sets_per_week: number;
  /** 0 means nothing at all this week; 1 means the pattern was held. */
  share_of_baseline: number | null;
  days_since_last_exposure: number | null;
  /**
   * Why it is flagged. Whether it was deliberate — deferred for recovery,
   * replaced by something equivalent — is not in these rows. That reading
   * belongs to whoever has the notes, and a deferred exercise is not a
   * coaching failure.
   */
  trigger: "below_established_pattern" | "absent";
}

export interface LoadAnalysis {
  load_kg: number;
  attempts: number;
  stood: number;
  received_not_stood: number;
  missed: number;
  /** Null below the floor: a rate off three attempts describes nothing. */
  stand_rate_pct: number | null;
  quality_range: [number, number] | null;
  previous_week: { attempts: number; stood: number } | null;
  baseline: { attempts: number; stood: number; stand_rate_pct: number | null } | null;
}

export interface SkillAnalysis {
  variation: string;
  attempts: number | null;
  successes: number | null;
  longest_hold: number | null;
  min_hold_seconds: number | null;
  basis: "attempt" | "summary";
  previous_week: { attempts: number | null; successes: number | null; longest_hold: number | null } | null;
  determined: "insufficient" | null;
  reason: string | null;
}

/**
 * How comparable the week is, before anything is read from it.
 *
 * A load with no machine against it cannot be matched, a set with no load is
 * a set and nothing more, and a week whose sets are mostly either is a week
 * the engine can count but not compare. Stated up front so a report thin on
 * findings is read as a thin record rather than as a quiet week.
 */
export interface Coverage {
  days_with_records: number;
  /** Stated as rest. A decision, and not the same as silence. */
  rest_days: string[];
  /** Nobody said what these were. Not rest, not training — unsaid. */
  unclassified_days: string[];
  /** Reconstructed rows in the week, excluded from every figure above. */
  imported_rows_excluded: number;
  hypertrophy: {
    working_sets: number;
    sets_without_machine: number;
    sets_without_load: number;
    /** Setups with a comparable earlier observation. The matchable ones. */
    matched_setups: number;
    /** Setups worked this week at all, matched or not. */
    setups: number;
  };
  snatch_blocks: number;
  skill_variations: number;
}

export interface WeekAnalysis {
  week_start: string;
  week_end: string;
  thresholds: Thresholds;
  coverage: Coverage;
  snatch: {
    by_load: LoadAnalysis[];
    attempts: number;
    stood: number;
    failure_modes: { mode: string; blocks: number }[];
    /**
     * Stated rather than left to be assumed. The outcome enum records that a
     * lift was caught and not stood; it does not record whether standing was
     * attempted, so a chosen catch and a failed stand are the same row.
     */
    deliberate_catch_distinguishable: false;
  };
  calisthenics: SkillAnalysis[];
  muscle_groups: GroupAnalysis[];
  neglect: NeglectFlag[];
}

type Reference = {
  /**
   * Exercise id to muscle group, which is how Progress has always filed a
   * set. It was keyed on the name here, which held only while no two
   * exercises shared one — two derivations agreeing for two different
   * reasons is the kind of agreement that stops one day without warning.
   */
  groupOfExercise: Map<number, { slug: string; name: string }>;
  groups: { slug: string; name: string }[];
  /** Last date each group was trained, all time, logged rows only. */
  lastExposure: Map<string, string>;
};

const dayDiff = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86400000);

const round1 = (n: number) => Math.round(n * 10) / 10;

/** Working sets only. A drop is the tail of the set above it. */
const working = (sets: WeekSet[]) => sets.filter((s) => !s.is_drop);

function setupKey(s: WeekSet) {
  // A null machine is not the same machine. It is an unrecorded one, and
  // treating the two as equal is how a cable load gets compared with a plate.
  return [s.exercise, s.machine ?? "«machine not recorded»", s.gym ?? "«gym not recorded»"].join(
    " · ",
  );
}

export function analyseWeek(
  weekStart: string,
  weekEnd: string,
  thisWeek: WeekFacts,
  previousWeek: WeekFacts,
  baseline: WeekFacts,
  reference: Reference,
  thresholds: Thresholds = DEFAULT_THRESHOLDS,
): WeekAnalysis {
  const groups = analyseGroups(
    weekEnd,
    thisWeek,
    previousWeek,
    baseline,
    reference,
    thresholds,
  );

  const weekSets = working(thisWeek.hypertrophySets).filter(
    (s) => s.date >= weekStart && s.date <= weekEnd,
  );

  return {
    week_start: weekStart,
    week_end: weekEnd,
    thresholds,
    coverage: {
      days_with_records: thisWeek.daysWithRecords,
      rest_days: thisWeek.restDays,
      unclassified_days: thisWeek.unclassifiedDays,
      imported_rows_excluded: thisWeek.importedRows,
      hypertrophy: {
        working_sets: weekSets.reduce((t, s) => t + s.sets_count, 0),
        sets_without_machine: weekSets.filter((s) => s.machine === null).length,
        sets_without_load: weekSets.filter((s) => s.load_kg === null).length,
        matched_setups: groups.reduce((t, g) => t + g.matched.length, 0),
        setups: new Set(weekSets.map(setupKey)).size,
      },
      snatch_blocks: thisWeek.snatchBlocks.length,
      skill_variations: thisWeek.calisthenics.length,
    },
    snatch: analyseSnatch(thisWeek, previousWeek, baseline),
    calisthenics: analyseSkills(thisWeek.calisthenics, previousWeek.calisthenics),
    muscle_groups: groups,
    neglect: detectNeglect(groups, thresholds),
  };
}

/* ---- snatch -------------------------------------------------------------- */

function fullLifts(facts: WeekFacts): WeekSnatchBlock[] {
  // Pulls, drills and warm-ups are not snatches and never reach a rate.
  return facts.snatchBlocks.filter((b) => b.counts_as_full_lift && !b.is_warmup);
}

function tally(blocks: WeekSnatchBlock[]) {
  let attempts = 0;
  let stood = 0;
  let received = 0;
  for (const b of blocks) {
    attempts += b.attempts ?? 0;
    stood += b.full_stand_successes ?? 0;
    received += b.received_not_stood ?? 0;
  }
  return { attempts, stood, received };
}

function analyseSnatch(
  thisWeek: WeekFacts,
  previousWeek: WeekFacts,
  baseline: WeekFacts,
): WeekAnalysis["snatch"] {
  const blocks = fullLifts(thisWeek);
  const loads = [...new Set(blocks.map((b) => Number(b.weight_kg)).filter((w) => w > 0))].sort(
    (a, b) => a - b,
  );

  const at = (source: WeekFacts, load: number) =>
    fullLifts(source).filter((b) => Number(b.weight_kg) === load);

  const by_load: LoadAnalysis[] = loads.map((load) => {
    const mine = at(thisWeek, load);
    const { attempts, stood, received } = tally(mine);
    const qualities = mine.map((b) => b.quality_10).filter((q): q is number => q != null);
    const prev = tally(at(previousWeek, load));
    const base = tally(at(baseline, load));

    return {
      load_kg: load,
      attempts,
      stood,
      received_not_stood: received,
      missed: Math.max(attempts - stood - received, 0),
      stand_rate_pct:
        attempts >= MIN_ATTEMPTS_FOR_RATE ? round1((100 * stood) / attempts) : null,
      quality_range:
        qualities.length > 0 ? [Math.min(...qualities), Math.max(...qualities)] : null,
      previous_week: prev.attempts > 0 ? { attempts: prev.attempts, stood: prev.stood } : null,
      baseline:
        base.attempts > 0
          ? {
              attempts: base.attempts,
              stood: base.stood,
              stand_rate_pct:
                base.attempts >= MIN_ATTEMPTS_FOR_RATE
                  ? round1((100 * base.stood) / base.attempts)
                  : null,
            }
          : null,
    };
  });

  const modes = new Map<string, number>();
  for (const b of blocks) {
    if (b.failure_mode) modes.set(b.failure_mode, (modes.get(b.failure_mode) ?? 0) + 1);
  }

  const total = tally(blocks);
  return {
    by_load,
    attempts: total.attempts,
    stood: total.stood,
    failure_modes: [...modes.entries()]
      .map(([mode, blocksSeen]) => ({ mode, blocks: blocksSeen }))
      .sort((a, b) => b.blocks - a.blocks),
    deliberate_catch_distinguishable: false,
  };
}

/* ---- calisthenics -------------------------------------------------------- */

function analyseSkills(now: WeekSkill[], before: WeekSkill[]): SkillAnalysis[] {
  // Keyed on the variation throughout. A wall handstand and a freestanding
  // one are not one skill with a success rate between them.
  return now.map((skill) => {
    const prior = before.find((p) => p.variation === skill.variation) ?? null;
    const comparable =
      prior !== null && prior.basis === skill.basis && skill.basis === "attempt";

    return {
      variation: skill.variation,
      attempts: skill.attempts,
      successes: skill.successes,
      longest_hold: skill.longestHold,
      min_hold_seconds: skill.minHoldSeconds,
      basis: skill.basis,
      previous_week: prior
        ? {
            attempts: prior.attempts,
            successes: prior.successes,
            longest_hold: prior.longestHold,
          }
        : null,
      determined: comparable ? null : "insufficient",
      reason: !prior
        ? "No record of this variation in the week before, so nothing to compare with."
        : prior.basis !== skill.basis
          ? "One week counts individual attempts and the other carries a block summary; those are not the same quantity."
          : skill.basis === "summary"
            ? "Both weeks are block summaries rather than counted attempts."
            : null,
    };
  });
}

/* ---- hypertrophy, one muscle group at a time ----------------------------- */

function analyseGroups(
  weekEnd: string,
  thisWeek: WeekFacts,
  previousWeek: WeekFacts,
  baseline: WeekFacts,
  reference: Reference,
  thresholds: Thresholds,
): GroupAnalysis[] {
  const groupOf = (s: WeekSet) => reference.groupOfExercise.get(s.exercise_id) ?? null;

  const inWindow = (facts: WeekFacts, from: string, to: string) =>
    working(facts.hypertrophySets).filter((s) => s.date >= from && s.date <= to);

  const now = inWindow(thisWeek, thisWeek.weekStart, thisWeek.weekEnd);
  const prev = inWindow(previousWeek, previousWeek.weekStart, previousWeek.weekEnd);
  const base = inWindow(baseline, baseline.weekStart, baseline.weekEnd);

  const forGroup = (rows: WeekSet[], slug: string) =>
    rows.filter((s) => groupOf(s)?.slug === slug);

  return reference.groups.map((group) => {
    const mine = forGroup(now, group.slug);
    const prevRows = forGroup(prev, group.slug);
    const baseRows = forGroup(base, group.slug);

    const sets = (rows: WeekSet[]) => rows.reduce((t, s) => t + s.sets_count, 0);
    const days = (rows: WeekSet[]) => new Set(rows.map((s) => s.date)).size;

    const last = reference.lastExposure.get(group.slug) ?? null;

    return {
      slug: group.slug,
      name: group.name,
      exposures: days(mine),
      exercises: [...new Set(mine.map((s) => s.exercise))].sort(),
      working_sets: sets(mine),
      previous_week: { exposures: days(prevRows), working_sets: sets(prevRows) },
      baseline: {
        weeks: thresholds.baseline_weeks,
        sets_per_week: round1(sets(baseRows) / thresholds.baseline_weeks),
        exposures_per_week: round1(days(baseRows) / thresholds.baseline_weeks),
      },
      days_since_last_exposure: last ? dayDiff(last, weekEnd) : null,
      matched: matchedChanges(mine, [...prevRows, ...baseRows]),
      determined: mine.length === 0 ? "insufficient" : null,
      reason:
        mine.length === 0
          ? last
            ? `Nothing recorded this week; last trained ${last}.`
            : "Nothing recorded this week, and no exposure on record at all."
          : null,
    };
  });
}

/**
 * The same exercise on the same machine at the same gym, now and the last
 * time before this week. Anything else is not a comparison: two gyms are
 * compared only where the equipment is known to be identical, and an
 * unrecorded machine is not known to be anything.
 */
function matchedChanges(now: WeekSet[], history: WeekSet[]): MatchedChange[] {
  const out: MatchedChange[] = [];

  for (const key of new Set(now.map(setupKey))) {
    const mine = now.filter((s) => setupKey(s) === key && s.load_kg != null && s.reps != null);
    if (mine.length === 0) continue;

    const earlier = history
      .filter((s) => setupKey(s) === key && s.load_kg != null && s.reps != null)
      .sort((a, b) => b.date.localeCompare(a.date));
    if (earlier.length === 0) continue;

    // The heaviest working set of the week against the most recent comparable
    // one before it. Not a mean: a mean of a top set and a back-off set
    // describes neither.
    const top = [...mine].sort(
      (a, b) => Number(b.load_kg) - Number(a.load_kg) || Number(b.reps) - Number(a.reps),
    )[0];
    const before = earlier[0];
    const [exercise, machine, gym] = key.split(" · ");

    out.push({
      setup: key,
      exercise,
      machine: machine.startsWith("«") ? null : machine,
      gym: gym.startsWith("«") ? null : gym,
      now: { load_kg: top.load_kg, reps: top.reps, rir: top.rir },
      before: {
        date: before.date,
        load_kg: before.load_kg,
        reps: before.reps,
        rir: before.rir,
      },
      load_delta: round1(Number(top.load_kg) - Number(before.load_kg)),
      reps_delta: Number(top.reps) - Number(before.reps),
    });
  }

  return out.sort((a, b) => a.setup.localeCompare(b.setup));
}

/* ---- neglect ------------------------------------------------------------- */

/**
 * Groups getting substantially less than their own recent history, measured
 * against that history and never against a target invented here.
 *
 * A flag is a question, not a verdict. Why a group is down — deferred for
 * recovery, replaced by something equivalent, or simply missed — is not in
 * these rows, and a deliberately deferred exercise is not a coaching failure.
 */
export function detectNeglect(
  groups: GroupAnalysis[],
  thresholds: Thresholds = DEFAULT_THRESHOLDS,
): NeglectFlag[] {
  const flags: NeglectFlag[] = [];

  for (const g of groups) {
    const baselineSets = g.baseline.sets_per_week;
    const share = baselineSets > 0 ? round1(g.working_sets / baselineSets) : null;

    const established = baselineSets >= thresholds.neglect_min_baseline_sets;
    const below = established && share !== null && share <= thresholds.neglect_shortfall;
    const absent =
      g.days_since_last_exposure !== null &&
      g.days_since_last_exposure >= thresholds.neglect_absent_days;

    // A group never trained is not neglected; it was never part of the week.
    if (!below && !absent) continue;
    if (!established && !absent) continue;

    flags.push({
      slug: g.slug,
      name: g.name,
      working_sets: g.working_sets,
      baseline_sets_per_week: baselineSets,
      share_of_baseline: share,
      days_since_last_exposure: g.days_since_last_exposure,
      trigger: below ? "below_established_pattern" : "absent",
    });
  }

  return flags.sort(
    (a, b) => (a.share_of_baseline ?? 0) - (b.share_of_baseline ?? 0),
  );
}

/* ---- a priority's goal, measured against the week in progress ----------- */

/**
 * Where a priority stated something countable, how much of it has happened.
 *
 * Read against the week being lived, not the week being reported, so the
 * focus panel answers "am I doing it" on a Wednesday rather than "did I"
 * on Sunday.
 *
 * Reaching the number is not the same as the training being good, and
 * nothing here says it is: this counts exposures and sets, which is all it
 * can see. The screen carries that caveat beside the figure.
 */
export interface GoalProgress {
  metric: "working_sets" | "exposures" | "snatch_attempts";
  area: string | null;
  done: number;
  of: number;
  /** Null where the area names nothing in the catalogue. */
  measurable: boolean;
}

export function measureGoal(
  goal: { metric: GoalProgress["metric"]; area?: string | null; value: number },
  analysis: WeekAnalysis,
): GoalProgress {
  const base = { metric: goal.metric, area: goal.area ?? null, of: goal.value };

  if (goal.metric === "snatch_attempts") {
    return { ...base, done: analysis.snatch.attempts, measurable: true };
  }

  const group = analysis.muscle_groups.find(
    (g) => g.slug === goal.area || g.name.toLowerCase() === (goal.area ?? "").toLowerCase(),
  );
  // A goal naming a group this app does not have is not a goal of zero. It
  // is a goal nothing can be counted against, and saying so beats a bar
  // sitting at nought all week.
  if (!group) return { ...base, done: 0, measurable: false };

  return {
    ...base,
    done: goal.metric === "exposures" ? group.exposures : group.working_sets,
    measurable: true,
  };
}
