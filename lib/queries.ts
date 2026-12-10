import { safeRead } from "./supabase";
import { LANE_METRICS } from "./historyLanes";
import type { MetricRow, SetRow, SnatchRow } from "./historyLanes";
import type { CoachWeeklyReport } from "./coach/report";
import { londonToday } from "./time";
import type { ThirdParty } from "./coach/verify";
import type {
  AssistanceType,
  BodySide,
  Experiment,
  CalisthenicsAttempt,
  CalisthenicsEntry,
  CoachReview,
  DailyMetric,
  Exercise,
  HypertrophySet,
  LastExerciseSetting,
  LastSkillSetting,
  ContextNote,
  MuscleGroup,
  MuscleRegion,
  Skill,
  SkillVariation,
  DailyMetricDef,
  DayRecord,
  FailureMode,
  Gym,
  Provenance,
  Session,
  Workstream,
  SessionBlock,
  SessionSummary,
  SnatchAttempt,
  SnatchBlock,
  SnatchObjective,
  SnatchSuccessByWeight,
  SnatchSuccessBySource,
  SnatchVariation,
  WeekdayThemes,
  SnatchTag,
  WarmupLadder,
  WeightPreset,
} from "./types";

/**
 * Server-side reads. Each returns `{ data, error }` so a page can show a setup
 * state when the migration has not been applied, rather than throwing a 500.
 */

export interface TodayData {
  /** The dimensions the check-in offers, defined as data in the database. */
  metricDefs: DailyMetricDef[];
  /** What has already been recorded for this day. */
  metrics: DailyMetric[];
  /** Null when today has no row at all, which means nothing has been said
   *  about it — distinct from a row saying it was a rest day. */
  day: DayRecord | null;
  /** Every visit on this date, oldest first. Usually one; two is legitimate. */
  sessions: Session[];
  blocks: SessionBlock[];
  snatchBlocks: SnatchBlock[];
  hypertrophySets: HypertrophySet[];
  calisthenicsEntries: CalisthenicsEntry[];
  calisthenicsAttempts: CalisthenicsAttempt[];
  /** Every lift of the day, in order. The block counters are a trigger-kept
   *  summary of these, so they are the detail behind every snatch figure. */
  snatchAttempts: SnatchAttempt[];
  /** The most recent logged value per metric, from before today. Shown as a
   *  reference beside each field and never filled in: a value you did not
   *  measure today is not a measurement of today. */
  lastMetricValues: (DailyMetric & { metric_date: string })[];
  /** What was lifted last time, so the form opens with an answer in it. */
  lastExerciseSettings: LastExerciseSetting[];
  lastSkillSettings: LastSkillSetting[];
  recentExerciseIds: number[];
  recentSkillVariationIds: number[];
  lastSession: SessionSummary | null;
  /** Notes anchored to this day, both the day's own and each workstream's. */
  notes: ContextNote[];
  /** The coach's review of this day, pasted in from outside. */
  review: CoachReview | null;
}

export async function getReferenceData() {
  /**
   * Catalogues come back whole, retired entries included.
   *
   * They were read with `.eq("is_active", true)`, and every name shown
   * against a logged record is looked up in them — so retiring an exercise
   * turned four hundred past sets into "Exercise", in the week brief, the
   * month brief, the coach brief and on Progress. Retiring is how this app
   * stops offering something without rewriting what it already recorded, so
   * it cannot be the thing that erases the record.
   *
   * The filter belongs where the choosing happens. Each picker drops the
   * retired entries itself, by `is_active`.
   *
   * Two keep the filter. `snatch_weight_presets` is a keypad list that no
   * row references, so a retired weight is simply gone and names nothing.
   * `third_parties` is the redaction list, where `is_active` decides whether
   * an alias is redacted at all — a different question, and not this one.
   */
  const [
    gyms, variations, presets, failureModes, tags, settings,
    muscleGroups, exercises, skills, skillVariations, assistanceTypes,
    thirdParties,
  ] = await Promise.all([
    safeRead<Gym[]>((c) =>
      c.from("gyms").select("*").order("sort_order"),
    ),
    safeRead<SnatchVariation[]>((c) =>
      c.from("snatch_variations").select("*").order("sort_order"),
    ),
    safeRead<WeightPreset[]>((c) =>
      c.from("snatch_weight_presets").select("*").eq("is_active", true).order("weight_kg"),
    ),
    safeRead<FailureMode[]>((c) =>
      c.from("failure_modes").select("*").order("sort_order"),
    ),
    safeRead<SnatchTag[]>((c) =>
      c.from("snatch_tags").select("*").order("sort_order"),
    ),
    safeRead<{ key: string; value: unknown }[]>((c) => c.from("settings").select("key, value")),
    safeRead<MuscleGroup[]>((c) =>
      c.from("muscle_groups").select("*").order("sort_order"),
    ),
    safeRead<Exercise[]>((c) =>
      c.from("exercises").select("*").order("sort_order"),
    ),
    safeRead<Skill[]>((c) =>
      c.from("skills").select("*").order("sort_order"),
    ),
    safeRead<SkillVariation[]>((c) =>
      c.from("skill_variations").select("*").order("sort_order"),
    ),
    safeRead<AssistanceType[]>((c) =>
      c.from("assistance_types").select("*").order("sort_order"),
    ),
    // The redaction list. Longest alias first, so "Miss T" is replaced before
    // a bare "T" could be — the redactor relies on that order.
    safeRead<ThirdParty[]>((c) =>
      c.from("third_parties").select("alias, role").eq("is_active", true),
    ),
  ]);

  const settingsMap = new Map((settings.data ?? []).map((row) => [row.key, row.value]));

  return {
    gyms: gyms.data ?? [],
    variations: variations.data ?? [],
    presets: presets.data ?? [],
    failureModes: failureModes.data ?? [],
    tags: tags.data ?? [],
    muscleGroups: muscleGroups.data ?? [],
    exercises: exercises.data ?? [],
    skills: skills.data ?? [],
    skillVariations: skillVariations.data ?? [],
    assistanceTypes: assistanceTypes.data ?? [],
    thirdParties: [...(thirdParties.data ?? [])].sort(
      (a, b) => b.alias.length - a.alias.length,
    ),
    objective: (settingsMap.get("snatch_objective") as SnatchObjective | undefined) ?? null,
    ladder: (settingsMap.get("snatch_warmup_ladder") as WarmupLadder | undefined) ?? null,
    weekdayThemes: (settingsMap.get("weekday_themes") as WeekdayThemes | undefined) ?? {},
    muscleRegions: (settingsMap.get("muscle_regions") as MuscleRegion[] | undefined) ?? [],
    heavyThresholdKg: (settingsMap.get("heavy_session_threshold_kg") as number | undefined) ?? null,
    error: gyms.error ?? variations.error ?? presets.error ?? settings.error,
  };
}

/**
 * The one review for a period, if one has been pasted.
 *
 * Keyed on the external id rather than the date columns, because that is the
 * unique constraint the write path upserts on — reading it the same way means
 * the screen cannot show two reviews where the database allows only one.
 */
export async function readReview(
  scope: "day" | "week" | "month",
  key: string,
): Promise<CoachReview | null> {
  const prefix = { day: "daily", week: "weekly", month: "monthly" }[scope];
  const result = await safeRead<CoachReview[]>((c) =>
    c
      .from("context_notes")
      .select<string, CoachReview>("id, content, anchor_date, period_label, updated_at")
      .eq("external_source_id", `${prefix}_review:${key}`)
      .limit(1),
  );
  return result.data?.[0] ?? null;
}

export async function getToday(date = londonToday()): Promise<TodayData & { error: string | null }> {
  // None of these seven needs any of the others, so they go together. They
  // used to be six awaits in a row, which cost six round trips to Supabase
  // on every page load — and on every router.refresh(), which the loggers
  // fire after each logged set. The depth that is real is three: the day's
  // sessions, then the rows belonging to them, then the attempts within
  // those rows.
  const [
    sessionResult,
    dayResult,
    defsResult,
    metricsResult,
    lastSessionResult,
    notesResult,
    review,
  ] = await Promise.all([
    safeRead<Session[]>((c) =>
      c
        .from("sessions")
        .select("*")
        .eq("session_date", date)
        .order("created_at", { ascending: true }),
    ),
    safeRead<DayRecord[]>((c) => c.from("days").select("*").eq("day", date).limit(1)),
    safeRead<DailyMetricDef[]>((c) =>
      c.from("daily_metric_defs").select("*").eq("is_active", true).order("sort_order"),
    ),
    safeRead<DailyMetric[]>((c) =>
      c
        .from("daily_metrics")
        .select("metric, value_numeric, value_text")
        .eq("metric_date", date)
        .eq("provenance", "logged"),
    ),
    safeRead<SessionSummary[]>((c) =>
      c
        .from("v_session_summary")
        .select("*")
        .lt("session_date", date)
        .order("session_date", { ascending: false })
        .limit(1),
    ),
    safeRead<ContextNote[]>((c) =>
      c
        .from("context_notes")
        .select<string, ContextNote>("*")
        .eq("anchor_date", date)
        // Notes written here, and the check-in text that 0015 folded in. The
        // imported pack is excluded: it belongs to the review screen, not to a
        // day's working surface. Leaving the folded rows out would have left
        // them saved and invisible, which is the failure the fold existed to
        // avoid.
        .in("source_type", ["authored_in_app", "daily_check_in"])
        .order("created_at", { ascending: true }),
    ),
    readReview("day", date),
  ]);

  const sessions = sessionResult.data ?? [];
  const day = dayResult.data?.[0] ?? null;
  const metricDefs = defsResult.data ?? [];
  const metrics = metricsResult.data ?? [];

  if (sessions.length === 0) {
    return {
      day,
      metricDefs,
      metrics,
      notes: notesResult.data ?? [],
      review,
      calisthenicsAttempts: [],
      snatchAttempts: [],
      sessions: [],
      blocks: [],
      hypertrophySets: [],
      calisthenicsEntries: [],
      lastMetricValues: [],
      lastExerciseSettings: [],
      lastSkillSettings: [],
      recentExerciseIds: [],
      recentSkillVariationIds: [],
      snatchBlocks: [],
      lastSession: lastSessionResult.data?.[0] ?? null,
      error: sessionResult.error,
    };
  }

  const sessionIds = sessions.map((s) => s.id);
  const [
    blocks, snatchBlocks, hypertrophySets, calisthenicsEntries,
    priorMetrics, lastExercise, lastSkill, recentExercises, recentSkills,
  ] = await Promise.all([
    safeRead<SessionBlock[]>((c) =>
      c.from("session_blocks").select("*").in("session_id", sessionIds).order("sort_order"),
    ),
    safeRead<SnatchBlock[]>((c) =>
      c
        .from("snatch_blocks")
        .select("*")
        .in("session_id", sessionIds)
        .order("logged_at", { ascending: true }),
    ),
    safeRead<HypertrophySet[]>((c) =>
      c.from("hypertrophy_sets").select("*").in("session_id", sessionIds).order("created_at"),
    ),
    safeRead<CalisthenicsEntry[]>((c) =>
      c.from("calisthenics_entries").select("*").in("session_id", sessionIds).order("created_at"),
    ),
    safeRead<(DailyMetric & { metric_date: string })[]>((c) =>
      c
        .from("daily_metrics")
        .select("metric, value_numeric, value_text, metric_date")
        .eq("provenance", "logged")
        .lt("metric_date", date)
        .order("metric_date", { ascending: false })
        .limit(400),
    ),
    safeRead<LastExerciseSetting[]>((c) => c.from("v_last_exercise_setting").select("*")),
    safeRead<LastSkillSetting[]>((c) => c.from("v_last_skill_setting").select("*")),
    safeRead<{ exercise_id: number }[]>((c) =>
      c.from("v_recent_exercises").select("exercise_id").limit(12),
    ),
    safeRead<{ skill_variation_id: number }[]>((c) =>
      c.from("v_recent_skills").select("skill_variation_id").limit(12),
    ),
  ]);

  // These read the rows behind every snatch and calisthenics figure, so they
  // have to run AFTER the blocks and entries they filter by — but not after
  // each other. They were once written above that destructure and threw a
  // ReferenceError on every request; safeRead caught it and returned an empty
  // list, so the attempts simply never appeared and nothing said why. Their
  // errors are surfaced below for the same reason.
  const [snatchAttemptsResult, attemptsResult] = await Promise.all([
    safeRead<SnatchAttempt[]>((c) =>
      c
        .from("snatch_attempts")
        .select<string, SnatchAttempt>("*")
        .in(
          "block_id",
          (snatchBlocks.data ?? []).map((b) => b.id),
        )
        .order("ordinal"),
    ),
    safeRead<CalisthenicsAttempt[]>((c) =>
      c
        .from("calisthenics_attempts")
        .select<string, CalisthenicsAttempt>("*")
        .in(
          "entry_id",
          (calisthenicsEntries.data ?? []).map((e) => e.id),
        )
        .order("ordinal"),
    ),
  ]);

  return {
    day,
    metricDefs,
    metrics,
    notes: notesResult.data ?? [],
    review,
    sessions,
    blocks: blocks.data ?? [],
    snatchBlocks: snatchBlocks.data ?? [],
    hypertrophySets: hypertrophySets.data ?? [],
    calisthenicsEntries: calisthenicsEntries.data ?? [],
    calisthenicsAttempts: attemptsResult.data ?? [],
    snatchAttempts: snatchAttemptsResult.data ?? [],
    lastMetricValues: dedupeByMetric(priorMetrics.data ?? []),
    lastExerciseSettings: lastExercise.data ?? [],
    lastSkillSettings: lastSkill.data ?? [],
    recentExerciseIds: (recentExercises.data ?? []).map((r) => r.exercise_id),
    recentSkillVariationIds: (recentSkills.data ?? []).map((r) => r.skill_variation_id),
    lastSession: lastSessionResult.data?.[0] ?? null,
    error:
      sessionResult.error ??
      blocks.error ??
      snatchBlocks.error ??
      snatchAttemptsResult.error ??
      attemptsResult.error,
  };
}

export interface SessionDigest {
  id: string;
  date: string;
  gym: string | null;
  workstreams: Workstream[];
  provenance: Provenance;
  notes: string | null;
  /** Heaviest load stood in the session. The number the session is judged on. */
  heaviestStoodKg: number | null;
  /** Heaviest load attempted, shown when nothing was stood. */
  heaviestAttemptedKg: number | null;
  snatchAttempts: number;
  snatchStood: number;
  snatchReceivedNotStood: number;
  hypertrophySets: number;
  volumeLoadKg: number;
  calisthenicsEntries: number;
  bestHoldSeconds: number | null;
}

export interface HistoryData {
  sessions: SessionDigest[];
  /**
   * The rows the month lanes are counted from, unaggregated.
   *
   * A digest answers "what was this session"; a lane answers "how much moved
   * on this day, in what, against how it felt". The second needs the load and
   * rep on each set and the muscle its exercise belongs to, which the digest
   * folds away, so the rows travel beside it rather than being read twice.
   */
  laneRows: { snatch: SnatchRow[]; sets: SetRow[]; metrics: MetricRow[] };
  /** Dates explicitly marked as rest. A date absent from both this and the
   *  session list was simply never logged, which is not the same thing. */
  restDays: string[];
  reconstructedCount: number;
  error: string | null;
}

/**
 * One digest per session, with the snatch, hypertrophy and calisthenics rows
 * folded in. The whole history is a few hundred rows, so it is aggregated here
 * rather than in another view: the shape of the summary is still changing, and
 * a view would have to be migrated every time it does.
 */
export async function getHistory(): Promise<HistoryData> {
  const [sessions, snatch, hypertrophy, calisthenics, rest, metrics] = await Promise.all([
    safeRead<SessionSummary[]>((c) =>
      c.from("v_session_summary").select("*").order("session_date", { ascending: false }),
    ),
    safeRead<
      {
        session_id: string;
        weight_kg: number | null;
        attempts: number | null;
        full_stand_successes: number | null;
        received_not_stood: number | null;
        // Generated: stood + caught, and null where attempts were never
        // counted. The lanes read this; the digest counts the parts.
        received_total: number | null;
        counts_as_full_lift: boolean;
      }[]
    >((c) =>
      c
        .from("v_snatch_blocks")
        .select(
          "session_id, weight_kg, attempts, full_stand_successes, received_not_stood, received_total, counts_as_full_lift",
        ),
    ),
    // load_kg and reps come too: volume_load_kg is generated with a
    // coalesce, so a set logged without a load arrives as 0 kg rather than as
    // nothing, and the lanes recompute from the parts to tell those apart.
    safeRead<
      {
        session_id: string;
        exercise_id: number;
        load_kg: number | null;
        reps: number | null;
        volume_load_kg: number | null;
        sets_count: number;
        is_drop: boolean;
      }[]
    >((c) =>
      c
        .from("hypertrophy_sets")
        .select("session_id, exercise_id, load_kg, reps, volume_load_kg, sets_count, is_drop"),
    ),
    safeRead<{ session_id: string; best_hold_seconds: number | null }[]>((c) =>
      c.from("calisthenics_entries").select("session_id, best_hold_seconds"),
    ),
    safeRead<{ day: string }[]>((c) =>
      c.from("days").select("day").eq("status", "rest").order("day", { ascending: false }),
    ),
    safeRead<MetricRow[]>((c) =>
      c
        .from("daily_metrics")
        .select<string, MetricRow>("metric_date, metric, value_numeric")
        .in("metric", LANE_METRICS)
        .not("value_numeric", "is", null),
    ),
  ]);

  const error = sessions.error ?? snatch.error ?? hypertrophy.error ?? calisthenics.error;
  const empty = { snatch: [], sets: [], metrics: [] };
  if (!sessions.data) {
    return { sessions: [], laneRows: empty, restDays: [], reconstructedCount: 0, error };
  }

  const digests = new Map<string, SessionDigest>(
    sessions.data.map((s) => [
      s.id,
      {
        id: s.id,
        date: s.session_date,
        gym: s.gym,
        workstreams: s.workstreams ?? [],
        provenance: s.provenance,
        notes: s.notes,
        heaviestStoodKg: null,
        heaviestAttemptedKg: null,
        snatchAttempts: 0,
        snatchStood: 0,
        snatchReceivedNotStood: 0,
        hypertrophySets: 0,
        volumeLoadKg: 0,
        calisthenicsEntries: 0,
        bestHoldSeconds: null,
      },
    ]),
  );

  for (const block of snatch.data ?? []) {
    const digest = digests.get(block.session_id);
    // Pulls and bottom stands are not full lifts and never count towards a
    // session's heaviest stood load.
    if (!digest || !block.counts_as_full_lift) continue;
    const weight = block.weight_kg === null ? null : Number(block.weight_kg);
    digest.snatchAttempts += block.attempts ?? 0;
    digest.snatchStood += block.full_stand_successes ?? 0;
    digest.snatchReceivedNotStood += block.received_not_stood ?? 0;
    if (weight !== null) {
      digest.heaviestAttemptedKg = Math.max(digest.heaviestAttemptedKg ?? 0, weight);
      if ((block.full_stand_successes ?? 0) > 0) {
        digest.heaviestStoodKg = Math.max(digest.heaviestStoodKg ?? 0, weight);
      }
    }
  }

  for (const set of hypertrophy.data ?? []) {
    const digest = digests.get(set.session_id);
    if (!digest) continue;
    // sets_count, and working sets only: the same rule the week charts and
    // the Coach's analysis keep. A drop is the tail of the set above it.
    if (!set.is_drop) digest.hypertrophySets += set.sets_count;
    digest.volumeLoadKg += Number(set.volume_load_kg ?? 0);
  }

  for (const entry of calisthenics.data ?? []) {
    const digest = digests.get(entry.session_id);
    if (!digest) continue;
    digest.calisthenicsEntries += 1;
    const hold = entry.best_hold_seconds === null ? null : Number(entry.best_hold_seconds);
    if (hold !== null) {
      digest.bestHoldSeconds = Math.max(digest.bestHoldSeconds ?? 0, hold);
    }
  }

  const list = [...digests.values()];
  return {
    sessions: list,
    laneRows: {
      snatch: snatch.data ?? [],
      sets: hypertrophy.data ?? [],
      // A metric read that failed is no readings, not readings of zero.
      metrics: metrics.data ?? [],
    },
    restDays: (rest.data ?? []).map((r) => r.day),
    reconstructedCount: list.filter((s) => s.provenance !== "logged").length,
    error,
  };
}

/** Rows arrive newest first, so the first of each metric is the latest. */
function dedupeByMetric<T extends { metric: string }>(rows: T[]): T[] {
  const seen = new Set<string>();
  return rows.filter((row) => {
    if (seen.has(row.metric)) return false;
    seen.add(row.metric);
    return true;
  });
}

export interface NotesData {
  notes: ContextNote[];
  counts: { pending: number; approved: number; rejected: number };
  months: string[];
  noteTypes: string[];
  error: string | null;
}

/**
 * The review queue. Notes stay invisible to the Coach until approved, so this
 * is the consent gate rather than a tidying exercise.
 */
export async function getContextNotes(filters: {
  status?: string;
  month?: string;
  noteType?: string;
}): Promise<NotesData> {
  const [listResult, allResult] = await Promise.all([
    safeRead<ContextNote[]>((c) => {
      let q = c
        .from("context_notes")
        .select(
          "id, external_source_id, note_type, category, content, anchor_date, period_label, evidence_status, sensitivity, candidate_numeric, tags, review_status, linked_session_id, workstream, exercise_id, skill_variation_id",
        )
        .order("anchor_date", { ascending: false, nullsFirst: false })
        .limit(200);
      if (filters.status && filters.status !== "all") q = q.eq("review_status", filters.status);
      if (filters.noteType) q = q.eq("note_type", filters.noteType);
      if (filters.month) {
        q = q.gte("anchor_date", `${filters.month}-01`).lte("anchor_date", `${filters.month}-31`);
      }
      return q;
    }),
    safeRead<{ review_status: string; note_type: string; anchor_date: string | null }[]>((c) =>
      c.from("context_notes").select("review_status, note_type, anchor_date"),
    ),
  ]);

  const all = allResult.data ?? [];
  return {
    notes: listResult.data ?? [],
    counts: {
      pending: all.filter((n) => n.review_status === "pending").length,
      approved: all.filter((n) => n.review_status === "approved").length,
      rejected: all.filter((n) => n.review_status === "rejected").length,
    },
    months: [...new Set(all.map((n) => n.anchor_date?.slice(0, 7)).filter(Boolean) as string[])].sort().reverse(),
    noteTypes: [...new Set(all.map((n) => n.note_type))].sort(),
    error: listResult.error ?? allResult.error,
  };
}

export interface DayDetail {
  date: string;
  day: DayRecord | null;
  sessions: Session[];
  /** Counts per session, so an empty one can be offered for deletion. */
  loggedCounts: Record<string, number>;
  metricDefs: DailyMetricDef[];
  metrics: DailyMetric[];
  lastMetricValues: (DailyMetric & { metric_date: string })[];
  /** The session's own records, so a past day can be read and corrected
   *  rather than merely counted. */
  blocks: SessionBlock[];
  snatchBlocks: SnatchBlock[];
  snatchAttempts: SnatchAttempt[];
  hypertrophySets: HypertrophySet[];
  calisthenicsEntries: CalisthenicsEntry[];
  calisthenicsAttempts: CalisthenicsAttempt[];
  notes: ContextNote[];
  review: CoachReview | null;
  error: string | null;
}

/** Everything attached to one calendar day, for the day editor. */
export async function getDayDetail(date: string): Promise<DayDetail> {
  const [dayResult, sessionResult, defsResult, metricsResult, priorResult] = await Promise.all([
    safeRead<DayRecord[]>((c) => c.from("days").select("*").eq("day", date).limit(1)),
    safeRead<Session[]>((c) =>
      c.from("sessions").select("*").eq("session_date", date).order("created_at"),
    ),
    safeRead<DailyMetricDef[]>((c) =>
      c.from("daily_metric_defs").select("*").eq("is_active", true).order("sort_order"),
    ),
    safeRead<DailyMetric[]>((c) =>
      c
        .from("daily_metrics")
        .select("metric, value_numeric, value_text")
        .eq("metric_date", date)
        .eq("provenance", "logged"),
    ),
    safeRead<(DailyMetric & { metric_date: string })[]>((c) =>
      c
        .from("daily_metrics")
        .select("metric, value_numeric, value_text, metric_date")
        .eq("provenance", "logged")
        .lt("metric_date", date)
        .order("metric_date", { ascending: false })
        .limit(400),
    ),
  ]);

  const sessions = sessionResult.data ?? [];
  const ids = sessions.map((s) => s.id);
  const loggedCounts: Record<string, number> = Object.fromEntries(ids.map((id) => [id, 0]));

  let blocks: SessionBlock[] = [];
  let snatchBlocks: SnatchBlock[] = [];
  let snatchAttempts: SnatchAttempt[] = [];
  let hypertrophySets: HypertrophySet[] = [];
  let calisthenicsEntries: CalisthenicsEntry[] = [];
  let calisthenicsAttempts: CalisthenicsAttempt[] = [];

  if (ids.length) {
    const [blockRows, snatch, hypertrophy, calisthenics] = await Promise.all([
      safeRead<SessionBlock[]>((c) =>
        c.from("session_blocks").select("*").in("session_id", ids).order("sort_order"),
      ),
      safeRead<SnatchBlock[]>((c) =>
        c.from("snatch_blocks").select("*").in("session_id", ids).order("logged_at"),
      ),
      safeRead<HypertrophySet[]>((c) =>
        c.from("hypertrophy_sets").select("*").in("session_id", ids).order("created_at"),
      ),
      safeRead<CalisthenicsEntry[]>((c) =>
        c.from("calisthenics_entries").select("*").in("session_id", ids).order("created_at"),
      ),
    ]);
    blocks = blockRows.data ?? [];
    snatchBlocks = snatch.data ?? [];
    hypertrophySets = hypertrophy.data ?? [];
    calisthenicsEntries = calisthenics.data ?? [];

    // After the rows they filter by, never before: reading these from above
    // the fetch is what made the attempts silently vanish on Today.
    const [snatchAttemptRows, calisthenicsAttemptRows] = await Promise.all([
      safeRead<SnatchAttempt[]>((c) =>
        c
          .from("snatch_attempts")
          .select<string, SnatchAttempt>("*")
          .in("block_id", snatchBlocks.map((b) => b.id))
          .order("ordinal"),
      ),
      safeRead<CalisthenicsAttempt[]>((c) =>
        c
          .from("calisthenics_attempts")
          .select<string, CalisthenicsAttempt>("*")
          .in("entry_id", calisthenicsEntries.map((e) => e.id))
          .order("ordinal"),
      ),
    ]);
    snatchAttempts = snatchAttemptRows.data ?? [];
    calisthenicsAttempts = calisthenicsAttemptRows.data ?? [];

    for (const row of [...snatchBlocks, ...hypertrophySets, ...calisthenicsEntries]) {
      loggedCounts[row.session_id] = (loggedCounts[row.session_id] ?? 0) + 1;
    }
  }

  const notesResult = await safeRead<ContextNote[]>((c) =>
    c
      .from("context_notes")
      .select<string, ContextNote>("*")
      .eq("anchor_date", date)
      .in("source_type", ["authored_in_app", "daily_check_in"])
      .order("created_at", { ascending: true }),
  );

  return {
    date,
    day: dayResult.data?.[0] ?? null,
    sessions,
    loggedCounts,
    metricDefs: defsResult.data ?? [],
    metrics: metricsResult.data ?? [],
    lastMetricValues: dedupeByMetric(priorResult.data ?? []),
    blocks,
    snatchBlocks,
    snatchAttempts,
    hypertrophySets,
    calisthenicsEntries,
    calisthenicsAttempts,
    notes: notesResult.data ?? [],
    review: await readReview("day", date),
    error: sessionResult.error ?? defsResult.error,
  };
}

export async function getSnatchSuccessByWeight() {
  return safeRead<SnatchSuccessByWeight[]>((c) =>
    c.from("v_snatch_success_by_weight").select("*").order("weight_kg"),
  );
}

/**
 * Imported history and newly logged training, kept apart. Averaging them would
 * dilute every new session into ten months of reconstruction.
 */
export async function getSnatchSuccessBySource() {
  return safeRead<SnatchSuccessBySource[]>((c) =>
    c.from("v_snatch_success_by_source").select("*").order("weight_kg"),
  );
}

export async function getRecentSessions(limit = 30) {
  return safeRead<SessionSummary[]>((c) =>
    c.from("v_session_summary").select("*").order("session_date", { ascending: false }).limit(limit),
  );
}

/**
 * The most recent block at a given load, used to prefill straps and variation
 * so a repeat weight does not have to be re-specified.
 */
export async function getLastBlockAtWeight(weightKg: number) {
  return safeRead<SnatchBlock[]>((c) =>
    c
      .from("snatch_blocks")
      .select("*")
      .eq("weight_kg", weightKg)
      .order("logged_at", { ascending: false })
      .limit(1),
  );
}

// ---------------------------------------------------------------------------
// Progress
// ---------------------------------------------------------------------------

/** One ISO week of one thing. `week` is the Monday. */
export interface WeekPoint {
  week: string;
  value: number;
}

/**
 * How much there is behind a window's figures.
 *
 * Carried beside every panel because the same chart drawn over seven days and
 * over a year looks identical and means something entirely different. A rate
 * from two attempts and one from two hundred are both "a rate"; only the n
 * says which you are reading.
 */
export interface ProgressCounts {
  /** Days with any record at all. Not days trained: a day may hold a note. */
  daysWithRecords: number;
  /** Weekly buckets that hold something. Below three, nothing is a trend. */
  weeksWithRecords: number;
  snatchBlocks: number;
  snatchAttempts: number;
  hypertrophySets: number;
  calisthenicsEntries: number;
  calisthenicsAttempts: number;
}

/**
 * The register, newest first within each status.
 *
 * Live questions come first because they are the ones that change what you
 * do next week; a concluded experiment is history and reads as such.
 */
export async function getExperiments(): Promise<Experiment[]> {
  const result = await safeRead<Experiment[]>((c) =>
    c.from("experiments").select<string, Experiment>("*").order("created_at", { ascending: false }),
  );
  const order: Record<string, number> = {
    collecting: 0,
    proposed: 1,
    concluded: 2,
    abandoned: 3,
  };
  return [...(result.data ?? [])].sort(
    (a, b) => (order[a.status] ?? 9) - (order[b.status] ?? 9),
  );
}

/**
 * The daily dimensions that describe recovery.
 *
 * A chosen handful rather than everything the check-in offers: these are the
 * ones a body question is asked of. Bodyweight and waist are measurements of
 * a different kind and belong with a trend, not with how sore you were.
 */
const RECOVERY_METRICS: { slug: string; label: string; max: number | null }[] = [
  { slug: "soreness", label: "Soreness", max: 10 },
  { slug: "fatigue", label: "Fatigue", max: 10 },
  { slug: "readiness", label: "Readiness", max: 10 },
  { slug: "sleep_quality", label: "Sleep quality", max: 10 },
  { slug: "sleep_duration", label: "Sleep", max: 14 },
  // Null: a step count has no ceiling worth drawing to, and a fixed one
  // would either clip a big day or squash every ordinary one into the floor.
  // Scaled to the window instead, which is why the axis is labelled.
  { slug: "steps", label: "Steps", max: null },
];

/**
 * A note filed under the thing it is about.
 *
 * Shown beside the loads rather than in a list of notes, which is the only
 * reason for anchoring one. It explains a number and is never counted as
 * one: nothing here reaches a volume, a rate or a comparison.
 */
export interface SubjectNote {
  date: string | null;
  category: string;
  content: string;
}

/** One logged row, as the drill-down reads it. */
export interface SetEntry {
  date: string;
  /** False for a reconstruction. Kept in the record, out of every comparison. */
  logged: boolean;
  load: number | null;
  reps: number | null;
  setsCount: number;
  rir: number | null;
  volume: number;
  isDrop: boolean;
  side: BodySide;
}

/** One exercise on one machine at one gym — the only comparable unit. */
export interface Setup {
  /** Machine and gym as recorded. Null where neither was noted. */
  machine: string | null;
  gym: string | null;
  sets: number;
  entries: SetEntry[];
}

export interface ExerciseDetail {
  exerciseId: number;
  exercise: string;
  group: string;
  sets: number;
  setups: Setup[];
  /** What you wrote about this exercise, newest first. */
  notes: SubjectNote[];
}

/**
 * One skill variation over the window, week by week.
 *
 * Consistency is the measurement here, not the best attempt. One spectacular
 * floating tuck in August says less than nine out of twelve across October,
 * so the weekly attempts carry their successes inside them: the volume and
 * the outcome in one mark, neither implying the other.
 *
 * Split by assistance wherever a variation was worked with more than one. A
 * banded attempt and an unassisted one are different capabilities sharing a
 * name — the same reason loads are never pooled across machines — and a rate
 * across both would describe neither.
 */
export interface SkillSeries {
  variation: string;
  skill: string;
  difficulty: number | null;
  /** The duration this variation's holds are measured against, if it is one. */
  minHoldSeconds: number | null;
  /** Named only where the same variation was worked with more than one. */
  assistance: string | null;
  attempts: number;
  successes: number;
  bestHoldSeconds: number | null;
  entries: number;
  basis: "attempt" | "mixed" | "summary";
  /** What you wrote about this variation, newest first. */
  notes: SubjectNote[];
  /**
   * Control, where it was recorded at all.
   *
   * `recorded` is the denominator and is usually smaller than the attempts:
   * most attempts say nothing about how they went up or came down, and
   * treating an unticked box as "not controlled" would manufacture failures
   * out of a field nobody filled in.
   */
  control: {
    ascent: { recorded: number; controlled: number };
    descent: { recorded: number; controlled: number };
  };
  /**
   * Technical quality as given, one number per entry that carried one.
   *
   * Never averaged, for the reason the snatch ratings are not: a 1-10
   * judgement made three times a week has no mean worth reading, and the
   * spread is the finding.
   */
  quality: number[];
  /** Weeks with something recorded. A week absent is a week absent. */
  weeks: { week: string; attempts: number; successes: number }[];
  /**
   * Longest hold per week, for the weeks that recorded one. Separate from
   * `weeks` on purpose: a week of attempts nobody timed is not a week of
   * zero-second holds, and plotting it as one would invent a collapse.
   */
  holdWeeks: { week: string; seconds: number }[];
}

export interface ProgressData {
  /** The window asked for. `from` is 1970 for "all", which is not a date. */
  from: string;
  to: string;
  /** The length of the window in days, null for all of it. */
  days: number | null;
  /** The earliest record actually found, so "all" can name a real start. */
  coveredFrom: string | null;
  counts: ProgressCounts;
  /** Stand rate per week at each load, substantiated full lifts only. */
  snatchByLoad: { load_kg: number; points: { week: string; attempts: number; stood: number }[] }[];
  /**
   * Every attempt at a load, sorted into what the record can actually say.
   *
   * Four classes, not five. A lift caught and not stood is one row in the
   * database whether standing was attempted and failed or never attempted
   * at all — the outcome enum records the result, not the intent — so a
   * deliberate catch and a failed stand are `received_not_stood` together
   * and cannot be separated here. Splitting them would be a guess dressed
   * as a measurement.
   *
   * `unclassified` is attempts the block never broke down: a total with no
   * stand count, or a stand count with no catch count. Not failures, and
   * not successes. Counted so the bar adds up to the attempts and the gap
   * is visible rather than quietly absorbed.
   *
   * `dropped` is kept apart and never summed with the rest. 0001 documents
   * why: the column overlaps received_not_stood by design, so a lift can be
   * both caught and dropped, and adding them would count it twice.
   */
  snatchOutcomes: {
    load_kg: number;
    attempts: number;
    stood: number;
    /** Caught and not stood. Deliberate or failed — indistinguishable. */
    received_not_stood: number;
    /** Never received. */
    missed: number;
    unclassified: number;
    dropped: number;
  }[];
  /** Bar lifted per week, working and warm-up kept apart. */
  snatchTonnage: { week: string; working: number; warmup: number }[];
  /**
   * Technical quality per load, as the ratings themselves.
   *
   * Every rated block is kept as its own number rather than reduced to a mean
   * or a median. Quality is a 1–10 judgement recorded two or three times a
   * week at a given load; the middle of three opinions is not a measurement,
   * and a line through it reads as a trend the data cannot carry. The spread
   * IS the finding — whether 45 kg is becoming consistently smooth is a
   * question about the spread closing, which an average hides.
   */
  snatchQuality: {
    load_kg: number;
    /** Logged full lifts at this load in the window. */
    blocks: number;
    /** How many of them carry a rating. The rest are not zeros. */
    rated: number;
    points: { week: string; qualities: number[] }[];
  }[];
  /** Rated blocks left out as reconstruction, so the omission can be named. */
  snatchQualityImported: number;
  /**
   * What each month of the window holds, and how it was recorded.
   *
   * Classified by HOW the records were made, never by whether there are
   * enough of them. Four sessions in September is either a quiet month or a
   * badly kept one, and no column of this table can tell you which — but it
   * can tell you that those four were recovered from a written source while
   * October's twelve were logged as they happened, which is usually the
   * answer. Absence of a row is absence of a record.
   */
  coverage: {
    /** "2026-09". */
    month: string;
    label: string;
    /** Days holding any record. Not days trained. */
    days: number;
    snatchBlocks: number;
    hypertrophySets: number;
    calisthenicsEntries: number;
    notes: number;
    basis: "logged" | "reconstructed" | "mixed" | "notes_only" | "nothing";
    /** The window cuts this month, so the counts are not the whole of it. */
    clipped: boolean;
    /** This is the month the window ends in. */
    current: boolean;
  }[];

  /**
   * What the weekly charts leave out, per workstream.
   *
   * Every per-week figure on this screen counts logged training only: a
   * reconstruction and a session you recorded are different kinds of claim,
   * and a bar cannot say which it is drawing. The counts are carried so each
   * section can say what it set aside rather than quietly dropping it.
   */
  imported: {
    snatchAttempts: number;
    hypertrophySets: number;
    calisthenicsAttempts: number;
  };
  /** Sets per week per muscle group. */
  setsByGroup: { week: string; groups: Record<string, number> }[];
  /**
   * Every exercise worked in the window, split by where it was worked.
   *
   * A setup is one exercise on one machine at one gym. Loads are not
   * comparable across those: 45 kg on a cable and 45 kg on a plate-loaded
   * machine are different resistances wearing the same number, so pooling
   * them would turn a change of equipment into progress. Nothing here is
   * summed across setups for that reason.
   */
  hypertrophyDetail: ExerciseDetail[];
  /** Volume load per week, in kg. */
  volumeByWeek: WeekPoint[];
  /** Per variation over the whole window. Never pooled across variations. */
  skills: SkillSeries[];
  /**
   * The daily dimensions that describe how recovered you are.
   *
   * Days, not weeks, and never averaged. These are single daily judgements —
   * the mean of seven of them is not a measurement, and a week with two
   * readings would draw the same mark as a week with seven. A day with no
   * reading is absent, which is not a nought.
   */
  body: {
    recovery: {
      slug: string;
      label: string;
      /** The top of the axis, rounded up from the window where unbounded. */
      max: number;
      days: { date: string; value: number }[];
    }[];
  };
  /**
   * Weekly coach reviews touching this window, newest first, plus an empty
   * slot for the current week so there is always somewhere to paste one.
   * `period_label` is the Monday.
   */
  weeklyReviews: { week: string; review: CoachReview | null }[];
  error: string | null;
}

/**
 * Everything the Progress screen counts, for one window.
 *
 * Aggregated here rather than in views, for the reason getHistory gives: the
 * shape of these summaries is still moving, and a view would need a migration
 * every time it does. A season of training is a few thousand rows.
 *
 * Weeks are ISO weeks starting Monday, matching fitness.week_start, so a week
 * here and a week in the database are the same week.
 */
export async function getProgress(days: number | null): Promise<ProgressData> {
  const to = londonToday();
  // Days rather than weeks, because the windows worth looking at are not all
  // whole weeks: a week of training and six months of it are both questions
  // worth asking, and 26.1 weeks is not a period anybody thinks in.
  const from = days
    ? new Date(Date.parse(to) - (days === 7 ? 6 : days) * 86400000).toISOString().slice(0, 10)
    : "1970-01-01";

  const [
    snatchBlocks, sets, exercises, groups, entries, variations, skills, gyms,
    assistanceTypes, noteRows, recoveryRows,
  ] = await Promise.all([
      safeRead<
        {
          session_date: string;
          weight_kg: number;
          attempts: number | null;
          full_stand_successes: number | null;
          received_not_stood: number | null;
          /** Overlaps received_not_stood by design. Never summed with it. */
          dropped: number | null;
          is_substantiated: boolean;
          is_warmup: boolean;
          quality_10: number | null;
          counts_as_full_lift: boolean;
          provenance: Provenance;
        }[]
      >((c) =>
        c
          .from("v_snatch_blocks")
          .select(
            "session_date, weight_kg, attempts, full_stand_successes, received_not_stood, dropped, is_substantiated, is_warmup, quality_10, counts_as_full_lift, provenance",
          )
          .gte("session_date", from)
          .lte("session_date", to),
      ),
      // `sessions` is typed as an array by the client, which cannot know a
      // to-one embed returns an object; it is cast at the point of use, as
      // the rest of this file does.
      // Drop sets are read too, and filtered where they do not belong, rather
      // than excluded at the query. They are real work: leaving them out of
      // the drill-down entirely would show an exercise session that never
      // happened as you performed it.
      safeRead<
        {
          exercise_id: number;
          volume_load_kg: number | null;
          is_drop: boolean;
          load_kg: number | null;
          reps: number | null;
          sets_count: number;
          rir: number | null;
          machine_label: string | null;
          side: BodySide;
          provenance: Provenance;
          sessions: unknown;
        }[]
      >((c) =>
        c
          .from("hypertrophy_sets")
          .select(
            "exercise_id, volume_load_kg, is_drop, load_kg, reps, sets_count, rir, machine_label, side, provenance, sessions(session_date, gym_id)",
          ),
      ),
      safeRead<Exercise[]>((c) => c.from("exercises").select("*")),
      safeRead<MuscleGroup[]>((c) => c.from("muscle_groups").select("*").order("sort_order")),
      safeRead<
        {
          id: string;
          skill_variation_id: number;
          attempts: number | null;
          successful_attempts: number | null;
          best_hold_seconds: number | null;
          quality_10: number | null;
          assistance_id: number | null;
          provenance: Provenance;
          sessions: unknown;
        }[]
      >((c) =>
        c
          .from("calisthenics_entries")
          .select(
            "id, skill_variation_id, attempts, successful_attempts, best_hold_seconds, quality_10, assistance_id, provenance, sessions(session_date)",
          ),
      ),
      safeRead<SkillVariation[]>((c) => c.from("skill_variations").select("*")),
      safeRead<Skill[]>((c) => c.from("skills").select("*")),
      safeRead<Gym[]>((c) => c.from("gyms").select("id, name")),
      safeRead<AssistanceType[]>((c) => c.from("assistance_types").select("id, name")),
      // Enough to place a note in a month. A month with notes and no rows is
      // not a month without training; it is a month nobody logged.
      safeRead<
        {
          anchor_date: string | null;
          period_label: string | null;
          content: string;
          category: string;
          exercise_id: number | null;
          skill_variation_id: number | null;
        }[]
      >((c) =>
        c
          .from("context_notes")
          .select(
            "anchor_date, period_label, content, category, exercise_id, skill_variation_id",
          )
          .order("anchor_date", { ascending: false }),
      ),
      safeRead<{ metric: string; metric_date: string; value_numeric: number | null }[]>((c) =>
        c
          .from("daily_metrics")
          .select("metric, metric_date, value_numeric")
          .in(
            "metric",
            RECOVERY_METRICS.map((m) => m.slug),
          )
          .gte("metric_date", from)
          .lte("metric_date", to)
          .order("metric_date"),
      ),
    ]);

  // --- snatch: attempts and stands per week, per load ----------------------
  //
  // Counted here rather than read from v_snatch_weekly, which pools every
  // provenance: that view fed these charts a mixture of lifts you logged and
  // lifts reconstructed from a chat message, while the by-load table at the
  // foot of the same screen was carefully splitting the two. A week of
  // reconstruction and a week of training drew the same bar.
  //
  // Logged only, and the attempts left out are counted so the omission can
  // be named rather than simply happening.
  const byLoad = new Map<number, { week: string; attempts: number; stood: number }[]>();
  const outcomes = new Map<
    number,
    {
      attempts: number;
      stood: number;
      received_not_stood: number;
      missed: number;
      unclassified: number;
      dropped: number;
    }
  >();
  let snatchImportedAttempts = 0;
  for (const b of snatchBlocks.data ?? []) {
    if (!b.is_substantiated || !b.counts_as_full_lift) continue;
    const attempts = Number(b.attempts ?? 0);
    if (b.provenance !== "logged") {
      snatchImportedAttempts += attempts;
      continue;
    }
    const load = Number(b.weight_kg);
    if (!Number.isFinite(load)) continue;
    const week = weekStartOf(b.session_date);

    /* ---- what this block can be said to have been --------------------- */
    //
    // A null count is not a zero. A block recording six attempts and no
    // stand count says nothing about how they went, and calling all six
    // failures would invent six failures.
    const stood = b.full_stand_successes == null ? null : Number(b.full_stand_successes);
    const caught = b.received_not_stood == null ? null : Number(b.received_not_stood);
    const sorted = (stood ?? 0) + (caught ?? 0);
    // Only once both halves are known does the remainder mean "never
    // received"; and never below zero, because a block whose parts exceed
    // its total is inconsistent rather than negative.
    const missed =
      stood !== null && caught !== null ? Math.max(attempts - sorted, 0) : 0;
    const entry = outcomes.get(load) ?? {
      attempts: 0,
      stood: 0,
      received_not_stood: 0,
      missed: 0,
      unclassified: 0,
      dropped: 0,
    };
    entry.attempts += attempts;
    entry.stood += stood ?? 0;
    entry.received_not_stood += caught ?? 0;
    entry.missed += missed;
    entry.unclassified += Math.max(attempts - sorted - missed, 0);
    // Overlapping by design, so it rides alongside and never in the sum.
    entry.dropped += Number(b.dropped ?? 0);
    outcomes.set(load, entry);
    const list = byLoad.get(load) ?? [];
    const point = list.find((p) => p.week === week);
    if (point) {
      point.attempts += attempts;
      point.stood += Number(b.full_stand_successes ?? 0);
    } else {
      list.push({ week, attempts, stood: Number(b.full_stand_successes ?? 0) });
    }
    byLoad.set(
      load,
      list.sort((x, y) => (x.week < y.week ? -1 : 1)),
    );
  }

  // --- snatch: tonnage per week, warm-up kept apart ------------------------
  const tonnage = new Map<string, { working: number; warmup: number }>();
  for (const b of snatchBlocks.data ?? []) {
    if (b.provenance !== "logged") continue;
    const week = weekStartOf(b.session_date);
    const entry = tonnage.get(week) ?? { working: 0, warmup: 0 };
    const kg = Number(b.weight_kg ?? 0) * Number(b.attempts ?? 0);
    if (b.is_warmup) entry.warmup += kg;
    else entry.working += kg;
    tonnage.set(week, entry);
  }

  // --- snatch: technical quality per load ----------------------------------
  //
  // Full lifts only: a power snatch and a full snatch at 45 kg are different
  // movements that share a weight, and one quality figure across them would
  // describe neither. Logged only: a rating reconstructed from a sentence in
  // August and one tapped after the lift are not the same claim, and this app
  // never averages the two. Warm-ups are out — a warm-up is performed
  // differently, and its loads would stretch the light end of every chart.
  const quality = new Map<number, Map<string, number[]>>();
  const qualityBlocks = new Map<number, number>();
  let snatchQualityImported = 0;
  for (const b of snatchBlocks.data ?? []) {
    if (!b.counts_as_full_lift || b.is_warmup) continue;
    if (b.provenance !== "logged") {
      if (b.quality_10 != null) snatchQualityImported += 1;
      continue;
    }
    const load = Number(b.weight_kg);
    if (!Number.isFinite(load)) continue;
    qualityBlocks.set(load, (qualityBlocks.get(load) ?? 0) + 1);
    if (b.quality_10 == null) continue;
    const weeks = quality.get(load) ?? new Map<string, number[]>();
    const week = weekStartOf(b.session_date);
    weeks.set(week, [...(weeks.get(week) ?? []), Number(b.quality_10)]);
    quality.set(load, weeks);
  }

  // --- hypertrophy: sets and volume per week -------------------------------
  const groupOf = new Map(
    (exercises.data ?? []).map((e) => [e.id, e.muscle_group_id as number | null]),
  );
  const groupName = new Map((groups.data ?? []).map((g) => [g.id, g.slug]));
  const perWeek = new Map<string, { groups: Record<string, number>; volume: number }>();
  let hypertrophyImportedSets = 0;
  for (const row of sets.data ?? []) {
    // Drops were excluded at the query before this read widened; the filter
    // moves here so the weekly set count and volume stay what they were.
    if (row.is_drop) continue;
    // Reconstruction is out of every weekly figure. A volume load worked out
    // from a sentence in August and one counted off logged sets in October
    // are not the same quantity, and a bar cannot say which it is.
    if (row.provenance !== "logged") {
      const date = (row.sessions as unknown as { session_date: string } | null)?.session_date;
      if (date && date >= from && date <= to) hypertrophyImportedSets += row.sets_count;
      continue;
    }
    const date = (row.sessions as unknown as { session_date: string } | null)?.session_date;
    if (!date || date < from || date > to) continue;
    const week = weekStartOf(date);
    const entry = perWeek.get(week) ?? { groups: {}, volume: 0 };
    const slug = groupName.get(groupOf.get(row.exercise_id) ?? -1) ?? "unassigned";
    // sets_count, not one per row. A row is a record and may stand for more
    // than one set; the headline figure on the same card sums it, the setup
    // detail below sums it, and the Coach's analysis sums it. Counting rows
    // here made the chart disagree with the number above it whenever a row
    // carried more than one set.
    entry.groups[slug] = (entry.groups[slug] ?? 0) + row.sets_count;
    entry.volume += Number(row.volume_load_kg ?? 0);
    perWeek.set(week, entry);
  }

  // --- hypertrophy: every exercise, split by where it was worked -----------
  //
  // The unit is the setup — exercise × machine × gym — because that is the
  // only thing a load means the same on. Machine labels are free text, so
  // they are matched on case and surrounding space only: "Cable" and "cable"
  // are one setup, "cable" and "cable crossover" are two. Guessing harder
  // than that would merge machines that are genuinely different, which is
  // the error this split exists to prevent.
  const exerciseName = new Map((exercises.data ?? []).map((e) => [e.id, e.name]));
  const gymName = new Map((gyms.data ?? []).map((g) => [g.id, g.name]));
  const detail = new Map<number, Map<string, Setup>>();
  for (const row of sets.data ?? []) {
    const session = row.sessions as unknown as {
      session_date: string;
      gym_id: number | null;
    } | null;
    const date = session?.session_date;
    if (!date || date < from || date > to) continue;

    const machine = row.machine_label?.trim() || null;
    const gym = session.gym_id == null ? null : (gymName.get(session.gym_id) ?? null);
    const key = `${machine?.toLowerCase() ?? ""}|${gym ?? ""}`;

    const setups = detail.get(row.exercise_id) ?? new Map<string, Setup>();
    const setup = setups.get(key) ?? { machine, gym, sets: 0, entries: [] };
    // Reconstruction counts as work done but not as a set you performed as
    // recorded, so it stays out of the setup's count and is named separately.
    if (row.provenance === "logged" && !row.is_drop) setup.sets += row.sets_count;
    setup.entries.push({
      date,
      logged: row.provenance === "logged",
      load: row.load_kg == null ? null : Number(row.load_kg),
      reps: row.reps,
      setsCount: row.sets_count,
      rir: row.rir,
      volume: Number(row.volume_load_kg ?? 0),
      isDrop: row.is_drop,
      side: row.side,
    });
    setups.set(key, setup);
    detail.set(row.exercise_id, setups);
  }

  // --- calisthenics: per variation, never pooled ---------------------------
  const inWindow = (entries.data ?? []).filter((e) => {
    const date = (e.sessions as unknown as { session_date: string } | null)?.session_date;
    return date && date >= from && date <= to;
  });
  const attemptRows = inWindow.length
    ? await safeRead<
        {
          entry_id: string;
          succeeded: boolean | null;
          hold_seconds: number | null;
          controlled_ascent: boolean | null;
          controlled_descent: boolean | null;
        }[]
      >((c) =>
        c
          .from("calisthenics_attempts")
          .select("entry_id, succeeded, hold_seconds, controlled_ascent, controlled_descent")
          .in(
            "entry_id",
            inWindow.map((e) => e.id),
          ),
      )
    : { data: [], error: null };

  const variationName = new Map((variations.data ?? []).map((v) => [v.id, v]));
  const skillName = new Map((skills.data ?? []).map((k) => [k.id, k.name]));
  const assistanceName = new Map((assistanceTypes.data ?? []).map((a) => [a.id, a.name]));

  type SkillAcc = {
    variationId: number;
    assistanceId: number | null;
    attempts: number;
    successes: number;
    best: number | null;
    entries: number;
    rows: number;
    ascentRecorded: number;
    ascentControlled: number;
    descentRecorded: number;
    descentControlled: number;
    quality: number[];
    weeks: Map<string, { attempts: number; successes: number; hold: number | null }>;
  };
  // Keyed on variation AND assistance: a banded attempt and an unassisted one
  // are different capabilities sharing a name. Where a variation turns out to
  // have been worked with only one assistance, the split collapses below and
  // the label is dropped rather than shown as a distinction that is not one.
  const perVariation = new Map<string, SkillAcc>();
  let calisthenicsImportedAttempts = 0;

  for (const entry of inWindow) {
    const date = (entry.sessions as unknown as { session_date: string }).session_date;
    const week = weekStartOf(date);
    const key = `${entry.skill_variation_id}|${entry.assistance_id ?? ""}`;
    const acc: SkillAcc = perVariation.get(key) ?? {
      variationId: entry.skill_variation_id,
      assistanceId: entry.assistance_id,
      attempts: 0,
      successes: 0,
      best: null,
      entries: 0,
      rows: 0,
      ascentRecorded: 0,
      ascentControlled: 0,
      descentRecorded: 0,
      descentControlled: 0,
      quality: [],
      weeks: new Map(),
    };
    // Totals keep the reconstruction and name their basis; the weekly chart
    // does not. A week of attempts counted off rows and a week recovered from
    // a summary draw the same bar, and the bar cannot say which it is. A
    // throwaway point when not logged, so a week already holding logged
    // attempts is not mutated behind the chart's back.
    const logged = entry.provenance === "logged";
    const point = logged
      ? (acc.weeks.get(week) ?? { attempts: 0, successes: 0, hold: null })
      : { attempts: 0, successes: 0, hold: null };
    if (!logged) calisthenicsImportedAttempts += entry.attempts ?? 0;

    const rows = (attemptRows.data ?? []).filter((a) => a.entry_id === entry.id);
    acc.entries += 1;
    if (entry.quality_10 != null) acc.quality.push(Number(entry.quality_10));
    // A null is a box nobody ticked, not a rep that was uncontrolled.
    for (const r of rows) {
      if (r.controlled_ascent !== null) {
        acc.ascentRecorded += 1;
        if (r.controlled_ascent) acc.ascentControlled += 1;
      }
      if (r.controlled_descent !== null) {
        acc.descentRecorded += 1;
        if (r.controlled_descent) acc.descentControlled += 1;
      }
    }
    if (rows.length > 0) {
      acc.rows += 1;
      acc.attempts += rows.length;
      point.attempts += rows.length;
      const won = rows.filter((a) => a.succeeded).length;
      acc.successes += won;
      point.successes += won;
      // Any recorded hold, not only a successful one. The seconds are the
      // measurement; the success is the verdict against the variation's
      // minimum. An 8 s L-sit against a 10 s bar is a miss and is still the
      // longest hold of that session.
      for (const r of rows) {
        const hold = r.hold_seconds == null ? null : Number(r.hold_seconds);
        if (hold === null) continue;
        if (acc.best === null || hold > acc.best) acc.best = hold;
        if (point.hold === null || hold > point.hold) point.hold = hold;
      }
    } else {
      acc.attempts += entry.attempts ?? 0;
      acc.successes += entry.successful_attempts ?? 0;
      point.attempts += entry.attempts ?? 0;
      point.successes += entry.successful_attempts ?? 0;
      const hold = entry.best_hold_seconds == null ? null : Number(entry.best_hold_seconds);
      if (hold !== null) {
        if (acc.best === null || hold > acc.best) acc.best = hold;
        if (point.hold === null || hold > point.hold) point.hold = hold;
      }
    }

    if (logged) acc.weeks.set(week, point);
    perVariation.set(key, acc);
  }

  // How many assistances each variation was worked with, so the label appears
  // only where it distinguishes something.
  const assistancesPer = new Map<number, Set<string>>();
  for (const acc of perVariation.values()) {
    const seen = assistancesPer.get(acc.variationId) ?? new Set<string>();
    seen.add(String(acc.assistanceId ?? ""));
    assistancesPer.set(acc.variationId, seen);
  }

  // --- the body ------------------------------------------------------------
  //
  // Per day, never per week. These are single daily judgements: a mean of
  // seven is not a measurement, and a week holding two readings would draw
  // the same mark as a week holding seven. Days without a reading are simply
  // not there.
  const body = {
    recovery: RECOVERY_METRICS.map((m) => {
      const days = (recoveryRows.data ?? [])
        .filter((r) => r.metric === m.slug && r.value_numeric != null)
        .map((r) => ({ date: r.metric_date, value: Number(r.value_numeric) }));
      return {
        slug: m.slug,
        label: m.label,
        // An unbounded dimension takes its ceiling from the window, rounded
        // up so the biggest day is a mark rather than the axis itself.
        max: m.max ?? roundUpScale(days.map((d) => d.value)),
        days,
      };
    }).filter((m) => m.days.length > 0),
  };

  // --- how much is behind all of it ----------------------------------------
  //
  // Derived from the aggregates above rather than counted separately, so the
  // n beside a chart is the n of that chart. A second pass over the rows
  // could disagree with what was drawn, and the whole point of an n is that
  // it describes the figure it sits next to.
  const dates = new Set<string>();
  for (const b of snatchBlocks.data ?? []) dates.add(b.session_date);
  for (const row of sets.data ?? []) {
    const date = (row.sessions as unknown as { session_date: string } | null)?.session_date;
    if (date && date >= from && date <= to) dates.add(date);
  }
  for (const e of inWindow) {
    const date = (e.sessions as unknown as { session_date: string } | null)?.session_date;
    if (date) dates.add(date);
  }

  // --- coverage, month by month --------------------------------------------
  //
  // Every month between the first record and the end of the window gets a
  // row, including the months holding nothing: a month missing from a list
  // reads as a month that did not happen, and the whole point here is that
  // a gap in the record is not a gap in the training.
  type MonthAcc = {
    days: Set<string>;
    snatchBlocks: number;
    hypertrophySets: number;
    calisthenicsEntries: number;
    notes: number;
    logged: number;
    other: number;
  };
  const months = new Map<string, MonthAcc>();
  const monthOf = (date: string) => date.slice(0, 7);
  const touch = (date: string): MonthAcc => {
    const key = monthOf(date);
    const acc = months.get(key) ?? {
      days: new Set<string>(),
      snatchBlocks: 0,
      hypertrophySets: 0,
      calisthenicsEntries: 0,
      notes: 0,
      logged: 0,
      other: 0,
    };
    months.set(key, acc);
    return acc;
  };
  const record = (acc: MonthAcc, date: string, provenance: Provenance) => {
    acc.days.add(date);
    if (provenance === "logged") acc.logged += 1;
    else acc.other += 1;
  };

  for (const b of snatchBlocks.data ?? []) {
    const acc = touch(b.session_date);
    acc.snatchBlocks += 1;
    record(acc, b.session_date, b.provenance);
  }
  for (const row of sets.data ?? []) {
    const date = (row.sessions as unknown as { session_date: string } | null)?.session_date;
    if (!date || date < from || date > to) continue;
    const acc = touch(date);
    acc.hypertrophySets += row.sets_count;
    record(acc, date, row.provenance);
  }
  for (const e of inWindow) {
    const date = (e.sessions as unknown as { session_date: string }).session_date;
    const acc = touch(date);
    acc.calisthenicsEntries += 1;
    record(acc, date, e.provenance);
  }
  for (const n of noteRows.data ?? []) {
    // A note dated to a day belongs to that day's month; one labelled with a
    // period belongs to that period. One with neither cannot be placed, and
    // is not guessed at.
    const key = n.anchor_date
      ? monthOf(n.anchor_date)
      : /^\d{4}-\d{2}$/.test(n.period_label ?? "")
        ? (n.period_label as string)
        : null;
    if (!key || key < monthOf(from) || key > monthOf(to)) continue;
    const acc = months.get(key) ?? {
      days: new Set<string>(),
      snatchBlocks: 0,
      hypertrophySets: 0,
      calisthenicsEntries: 0,
      notes: 0,
      logged: 0,
      other: 0,
    };
    acc.notes += 1;
    months.set(key, acc);
  }

  // Notes filed under a thing, grouped once for the two screens that read
  // them. Restricted to the window like everything else: a note from August
  // explaining an August load does not belong beside an October one.
  const notesByExercise = new Map<number, SubjectNote[]>();
  const notesBySkill = new Map<number, SubjectNote[]>();
  for (const n of noteRows.data ?? []) {
    if (n.anchor_date && (n.anchor_date < from || n.anchor_date > to)) continue;
    const note: SubjectNote = {
      date: n.anchor_date,
      category: n.category,
      content: n.content,
    };
    if (n.exercise_id != null) {
      notesByExercise.set(n.exercise_id, [...(notesByExercise.get(n.exercise_id) ?? []), note]);
    } else if (n.skill_variation_id != null) {
      notesBySkill.set(n.skill_variation_id, [
        ...(notesBySkill.get(n.skill_variation_id) ?? []),
        note,
      ]);
    }
  }

  const firstRecord = [...dates].sort()[0] ?? null;
  const windowStart = from === "1970-01-01" ? (firstRecord ?? to) : from;
  const coverage: ProgressData["coverage"] = [];
  for (let m = monthOf(windowStart); m <= monthOf(to); m = nextMonth(m)) {
    const acc = months.get(m);
    const rows = (acc?.logged ?? 0) + (acc?.other ?? 0);
    const monthStart = `${m}-01`;
    const monthEnd = endOfMonth(m);
    coverage.push({
      month: m,
      label: monthLabel(m),
      days: acc?.days.size ?? 0,
      snatchBlocks: acc?.snatchBlocks ?? 0,
      hypertrophySets: acc?.hypertrophySets ?? 0,
      calisthenicsEntries: acc?.calisthenicsEntries ?? 0,
      notes: acc?.notes ?? 0,
      basis:
        rows === 0
          ? (acc?.notes ?? 0) > 0
            ? "notes_only"
            : "nothing"
          : (acc?.other ?? 0) === 0
            ? "logged"
            : (acc?.logged ?? 0) === 0
              ? "reconstructed"
              : "mixed",
      clipped: monthStart < windowStart || monthEnd > to,
      current: monthOf(to) === m,
    });
  }

  const snatchAttemptTotal = [...byLoad.values()]
    .flat()
    .reduce((total, point) => total + point.attempts, 0);
  const hypertrophySetTotal = [...perWeek.values()].reduce(
    (total, week) => total + Object.values(week.groups).reduce((a, b) => a + b, 0),
    0,
  );
  const skillAttemptTotal = [...perVariation.values()].reduce((t, v) => t + v.attempts, 0);

  const counts: ProgressCounts = {
    daysWithRecords: dates.size,
    weeksWithRecords: new Set([
      ...tonnage.keys(),
      ...perWeek.keys(),
      ...[...byLoad.values()].flat().map((p) => p.week),
    ]).size,
    snatchBlocks: (snatchBlocks.data ?? []).length,
    snatchAttempts: snatchAttemptTotal,
    hypertrophySets: hypertrophySetTotal,
    calisthenicsEntries: inWindow.length,
    calisthenicsAttempts: skillAttemptTotal,
  };

  // Weekly reviews are listed by week, not by what was trained: a week with
  // a review and no training is still a week someone wrote about, and a week
  // with training and no review should show its empty slot.
  const weeklyResult = await safeRead<CoachReview[]>((c) =>
    c
      .from("context_notes")
      .select<string, CoachReview>("id, content, anchor_date, period_label, updated_at")
      .eq("note_type", "assistant_review")
      // By id, not by period_label: a monthly review carries a period label
      // too, and matching on that alone listed months among the weeks.
      .like("external_source_id", "weekly_review:%")
      .not("period_label", "is", null)
      .gte("period_label", from)
      .order("period_label", { ascending: false }),
  );
  const reviewed = weeklyResult.data ?? [];
  const thisWeek = weekStartOf(to);
  const weeklyReviews = [
    ...new Set([thisWeek, ...reviewed.map((r) => r.period_label as string)]),
  ]
    .sort((a, b) => (a < b ? 1 : -1))
    .map((week) => ({
      week,
      review: reviewed.find((r) => r.period_label === week) ?? null,
    }));

  return {
    from,
    to,
    days,
    coveredFrom: dates.size > 0 ? [...dates].sort()[0] : null,
    counts,
    snatchByLoad: [...byLoad.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([load_kg, points]) => ({ load_kg, points })),
    snatchOutcomes: [...outcomes.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([load_kg, counts]) => ({ load_kg, ...counts })),
    snatchTonnage: [...tonnage.entries()]
      .sort((a, b) => (a[0] < b[0] ? -1 : 1))
      .map(([week, v]) => ({ week, ...v })),
    snatchQuality: [...quality.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([load_kg, weeks]) => ({
        load_kg,
        blocks: qualityBlocks.get(load_kg) ?? 0,
        rated: [...weeks.values()].reduce((total, list) => total + list.length, 0),
        points: [...weeks.entries()]
          .sort((a, b) => (a[0] < b[0] ? -1 : 1))
          .map(([week, qualities]) => ({ week, qualities })),
      })),
    snatchQualityImported,
    coverage,
    imported: {
      snatchAttempts: snatchImportedAttempts,
      hypertrophySets: hypertrophyImportedSets,
      calisthenicsAttempts: calisthenicsImportedAttempts,
    },
    setsByGroup: [...perWeek.entries()]
      .sort((a, b) => (a[0] < b[0] ? -1 : 1))
      .map(([week, v]) => ({ week, groups: v.groups })),
    hypertrophyDetail: [...detail.entries()]
      .map(([exerciseId, setups]) => {
        const list = [...setups.values()].map((s) => ({
          ...s,
          // Newest first: the question asked of this screen is almost always
          // about the last session against the one before it.
          entries: [...s.entries].sort((a, b) => (a.date < b.date ? 1 : -1)),
        }));
        return {
          exerciseId,
          exercise: exerciseName.get(exerciseId) ?? "Exercise",
          group: groupName.get(groupOf.get(exerciseId) ?? -1) ?? "unassigned",
          notes: notesByExercise.get(exerciseId) ?? [],
          sets: list.reduce((total, s) => total + s.sets, 0),
          setups: list.sort((a, b) => b.sets - a.sets),
        };
      })
      .sort((a, b) => b.sets - a.sets),
    volumeByWeek: [...perWeek.entries()]
      .sort((a, b) => (a[0] < b[0] ? -1 : 1))
      .map(([week, v]) => ({ week, value: v.volume })),
    skills: [...perVariation.values()]
      .map((v) => {
        const variation = variationName.get(v.variationId);
        const weeks = [...v.weeks.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1));
        return {
          variation: variation?.name ?? "Skill",
          skill: skillName.get(variation?.skill_id ?? -1) ?? "",
          difficulty: variation?.difficulty ?? null,
          minHoldSeconds:
            variation?.min_hold_seconds == null ? null : Number(variation.min_hold_seconds),
          // Only where it tells the reader something: one assistance across
          // the window is a fact about the variation, not a split within it.
          assistance:
            (assistancesPer.get(v.variationId)?.size ?? 1) > 1
              ? (v.assistanceId == null
                  ? "no assistance recorded"
                  : (assistanceName.get(v.assistanceId) ?? "assistance"))
              : null,
          attempts: v.attempts,
          successes: v.successes,
          bestHoldSeconds: v.best,
          control: {
            ascent: { recorded: v.ascentRecorded, controlled: v.ascentControlled },
            descent: { recorded: v.descentRecorded, controlled: v.descentControlled },
          },
          quality: v.quality,
          entries: v.entries,
          notes: notesBySkill.get(v.variationId) ?? [],
          basis:
            v.rows === v.entries ? ("attempt" as const)
            : v.rows === 0 ? ("summary" as const)
            : ("mixed" as const),
          weeks: weeks.map(([week, p]) => ({
            week,
            attempts: p.attempts,
            successes: p.successes,
          })),
          holdWeeks: weeks
            .filter(([, p]) => p.hold != null)
            .map(([week, p]) => ({ week, seconds: p.hold as number })),
        };
      })
      .sort((a, b) => b.attempts - a.attempts),
    body,
    weeklyReviews,
    error: snatchBlocks.error ?? sets.error ?? entries.error,
  };
}

/**
 * A round number comfortably above the biggest value.
 *
 * 1, 2 or 5 times a power of ten, so the axis reads as a round figure rather
 * than as the maximum plus a bit — a top of 18,400 looks like a measurement
 * and is not one.
 */
function roundUpScale(values: number[]): number {
  const top = Math.max(...values, 1);
  const magnitude = Math.pow(10, Math.floor(Math.log10(top)));
  for (const step of [1, 2, 5, 10]) {
    if (top <= step * magnitude) return step * magnitude;
  }
  return 10 * magnitude;
}

/** "2026-09" -> "2026-10". */
function nextMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
}

/** The last day of a month, so a window edge can be told from a month edge. */
function endOfMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

const MONTH_NAMES = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

/** Spelled out, for the hydration reason the chart labels give. */
function monthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return `${MONTH_NAMES[m - 1] ?? m} ${y}`;
}

/** Monday of the ISO week, matching fitness.week_start. */
function weekStartOf(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  const iso = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - iso);
  return d.toISOString().slice(0, 10);
}

/* ===========================================================================
 * The catalogues, for the workout editor.
 *
 * Whole lists, retired entries included — this is the one screen whose job
 * is to show what has been retired and let it back. Every other reader wants
 * the offered subset and filters by `is_active` itself.
 *
 * `usage` is how many records point at each entry. It decides what the screen
 * may offer: an entry nothing references can be deleted outright, and one
 * with history can only be retired. The database already refuses the delete —
 * these counts are so the screen can say why before you press anything.
 * ======================================================================== */

export type CatalogueName =
  | "exercises"
  | "muscle_groups"
  | "skills"
  | "skill_variations"
  | "assistance_types"
  | "snatch_variations"
  | "failure_modes"
  | "snatch_tags"
  | "gyms";

/** Records per entry, by catalogue then id. Absent means none. */
export type CatalogueUsage = Record<string, Record<number, number>>;

export interface Catalogues {
  exercises: Exercise[];
  muscleGroups: MuscleGroup[];
  muscleRegions: MuscleRegion[];
  skills: Skill[];
  skillVariations: SkillVariation[];
  assistanceTypes: AssistanceType[];
  snatchVariations: SnatchVariation[];
  presets: WeightPreset[];
  failureModes: FailureMode[];
  snatchTags: SnatchTag[];
  gyms: Gym[];
  usage: CatalogueUsage;
  /** Null when the usage view is readable. Set when 0028 has not been run. */
  usageError: string | null;
  error: string | null;
}

export async function getCatalogues(): Promise<Catalogues> {
  const all = <T,>(table: string, order: string) =>
    safeRead<T[]>((c) => c.from(table).select("*").order(order));

  const [
    exercises, muscleGroups, skills, skillVariations, assistanceTypes,
    snatchVariations, presets, failureModes, snatchTags, gyms,
    settings, usageRows,
  ] = await Promise.all([
    all<Exercise>("exercises", "sort_order"),
    all<MuscleGroup>("muscle_groups", "sort_order"),
    all<Skill>("skills", "sort_order"),
    all<SkillVariation>("skill_variations", "sort_order"),
    all<AssistanceType>("assistance_types", "sort_order"),
    all<SnatchVariation>("snatch_variations", "sort_order"),
    all<WeightPreset>("snatch_weight_presets", "weight_kg"),
    all<FailureMode>("failure_modes", "sort_order"),
    all<SnatchTag>("snatch_tags", "sort_order"),
    all<Gym>("gyms", "sort_order"),
    safeRead<{ key: string; value: unknown }[]>((c) =>
      c.from("settings").select("key, value").eq("key", "muscle_regions"),
    ),
    safeRead<{ catalogue: string; item_id: number; records: number }[]>((c) =>
      c.from("v_catalogue_usage").select("*"),
    ),
  ]);

  const usage: CatalogueUsage = {};
  for (const row of usageRows.data ?? []) {
    (usage[row.catalogue] ??= {})[row.item_id] = Number(row.records);
  }

  return {
    exercises: exercises.data ?? [],
    muscleGroups: muscleGroups.data ?? [],
    muscleRegions:
      ((settings.data ?? [])[0]?.value as MuscleRegion[] | undefined) ?? [],
    skills: skills.data ?? [],
    skillVariations: skillVariations.data ?? [],
    assistanceTypes: assistanceTypes.data ?? [],
    snatchVariations: snatchVariations.data ?? [],
    presets: presets.data ?? [],
    failureModes: failureModes.data ?? [],
    snatchTags: snatchTags.data ?? [],
    gyms: gyms.data ?? [],
    usage,
    // Named rather than swallowed. Without the view every count reads zero,
    // and a zero is what will later unlock a delete button.
    usageError: usageRows.error,
    error: exercises.error ?? skillVariations.error ?? snatchVariations.error,
  };
}

/* ===========================================================================
 * The weekly coaching reports.
 *
 * Assessments, never observations. These rows hold a reading of a week; the
 * week itself is in the training tables and is not touched by anything here.
 * ======================================================================== */

const REPORT_COLUMNS =
  "id, week_start, week_end, generated_at, report_version, status, " +
  "data_snapshot, performance_assessment, previous_plan_evaluation, " +
  "next_week_priorities, verdict, report_markdown, warnings, analysis_version, " +
  "verifier_status, unsourced_numbers";

/** The current reading of each week, newest first. Drafts are not included. */
export async function getPublishedReports(limit = 26): Promise<CoachWeeklyReport[]> {
  const result = await safeRead<CoachWeeklyReport[]>((c) =>
    c
      .from("coach_weekly_reports")
      .select<string, CoachWeeklyReport>(REPORT_COLUMNS)
      .eq("status", "published")
      .order("week_start", { ascending: false })
      .limit(limit),
  );
  return result.data ?? [];
}

/**
 * Every version for one week, newest first: the published one, and the
 * readings it superseded. A recommendation acted on last Sunday was made by
 * one of those, so they stay readable rather than being replaced.
 */
export async function getReportVersions(weekStart: string): Promise<CoachWeeklyReport[]> {
  const result = await safeRead<CoachWeeklyReport[]>((c) =>
    c
      .from("coach_weekly_reports")
      .select<string, CoachWeeklyReport>(REPORT_COLUMNS)
      .eq("week_start", weekStart)
      .order("report_version", { ascending: false }),
  );
  return result.data ?? [];
}

/**
 * The reading a new report must evaluate: the published report for the week
 * before this one. Null when there is none, which is not the same as one
 * that recommended nothing.
 */
export async function getPreviousReport(weekStart: string): Promise<CoachWeeklyReport | null> {
  const result = await safeRead<CoachWeeklyReport[]>((c) =>
    c
      .from("coach_weekly_reports")
      .select<string, CoachWeeklyReport>(REPORT_COLUMNS)
      .eq("status", "published")
      .lt("week_start", weekStart)
      .order("week_start", { ascending: false })
      .limit(1),
  );
  return result.data?.[0] ?? null;
}

/* ===========================================================================
 * The intelligence panel's findings, and the sources they cite.
 * ======================================================================== */

export interface CoachFinding {
  id: string;
  generated_at: string;
  rank: number;
  workstream: Workstream | null;
  headline: string;
  evidence: { text?: string } | null;
  interpretation: string | null;
  confidence: "high" | "moderate" | "low" | "insufficient";
  confidence_note: string | null;
  action: "maintain" | "monitor" | "modify" | "investigate";
  /** Resolved from the join table. Only verified sources can be here. */
  sources: { id: string; citation: string; identifier: string; title: string }[];
}

/** The live run, newest first. Superseded runs stay in the table. */
export async function getLiveFindings(): Promise<CoachFinding[]> {
  const findings = await safeRead<Omit<CoachFinding, "sources">[]>((c) =>
    c
      .from("coach_findings")
      .select<string, Omit<CoachFinding, "sources">>(
        "id, generated_at, rank, workstream, headline, evidence, interpretation, " +
          "confidence, confidence_note, action",
      )
      .eq("superseded", false)
      .order("rank"),
  );
  const rows = findings.data ?? [];
  if (rows.length === 0) return [];

  // The embed comes back as an array whatever the cardinality, so it is
  // typed as one and flattened below rather than cast into a shape the
  // client does not actually return.
  const links = await safeRead<
    {
      finding_id: string;
      coach_evidence: { id: string; citation: string; identifier: string; title: string }[];
    }[]
  >((c) =>
    c
      .from("coach_finding_sources")
      .select("finding_id, coach_evidence(id, citation, identifier, title)")
      .in(
        "finding_id",
        rows.map((r) => r.id),
      ),
  );

  return rows.map((row) => ({
    ...row,
    sources: (links.data ?? [])
      .filter((l) => l.finding_id === row.id)
      .flatMap((l) => l.coach_evidence ?? []),
  }));
}
