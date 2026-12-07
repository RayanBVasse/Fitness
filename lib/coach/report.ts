import { z } from "zod";

/**
 * The shape of a weekly coaching report.
 *
 * One definition, used by the endpoint that accepts a report and by the page
 * that renders one, so a report cannot be stored in a shape the screen will
 * not show.
 *
 * The prose may be written outside this app. The arithmetic is not trusted
 * for being well formed: the publish path recomputes the week's facts here
 * and runs the same verifier the Coach's answers go through. What this file
 * defines is the vocabulary, not the authority.
 */

/** Bumped when the derivation of a figure changes, so the archive stays honest. */
export const ANALYSIS_VERSION = "2026.12-p1";

/** Four verdicts, and the fourth is an answer. */
export const VERDICTS = ["improved", "maintained", "declined", "insufficient"] as const;
export type Verdict = (typeof VERDICTS)[number];

export const VERDICT_LABELS: Record<Verdict, string> = {
  improved: "Improved",
  maintained: "Maintained",
  declined: "Declined",
  insufficient: "Insufficient data",
};

/**
 * What happened to a recommendation.
 *
 * Five readings, because "deferred for recovery" and "not achieved" are
 * different facts about a week and collapsing them loses the reason. The
 * register behind them keeps four — this maps onto those when the row is
 * updated, and keeps the fuller reading here.
 */
export const ADHERENCE = [
  "achieved",
  "partly",
  "deferred",
  "not_achieved",
  "unverified",
] as const;
export type Adherence = (typeof ADHERENCE)[number];

export const ADHERENCE_LABELS: Record<Adherence, string> = {
  achieved: "Achieved",
  partly: "Partly achieved",
  deferred: "Deferred for recovery",
  not_achieved: "Not achieved",
  unverified: "Unverified",
};

/** How each reading is recorded in the register, where follow-through lives. */
export const ADHERENCE_TO_FOLLOWED: Record<Adherence, "followed" | "partly" | "declined" | "not_yet"> = {
  achieved: "followed",
  partly: "partly",
  // A recommendation set aside for recovery was read and decided against for
  // this week. That is a decision, not a silence.
  deferred: "declined",
  not_achieved: "not_yet",
  unverified: "not_yet",
};

const assessment = z.object({
  /** "snatch", "calisthenics", or a muscle group slug. */
  area: z.string().trim().min(1).max(60),
  scope: z.enum(["workstream", "muscle_group"]),
  verdict: z.enum(VERDICTS),
  /** One sentence. What the verdict rests on goes in `evidence`. */
  statement: z.string().trim().min(1).max(600),
  /** The figures it was read from, each traceable to the snapshot. */
  evidence: z.array(z.string().trim().min(1).max(300)).max(12).default([]),
});

/**
 * Two questions, kept apart.
 *
 * Whether the advice was taken and whether it worked are independent, and
 * collapsing them is how an exposure target met becomes "improved" without
 * anything having improved. A week can follow a recommendation exactly and
 * perform worse; it can defer one for recovery and perform better.
 */
const priorPlanItem = z.object({
  /** The register row this was, where there is one. */
  experiment_id: z.string().uuid().nullish(),
  statement: z.string().trim().min(1).max(600),
  /** Was it done? */
  adherence: z.enum(ADHERENCE),
  adherence_note: z.string().trim().max(600).nullish(),
  /** Did it help? Insufficient where doing it showed nothing either way. */
  performance: z.enum(VERDICTS).nullish(),
  performance_note: z.string().trim().max(600).nullish(),
  /** The figures either reading rests on. */
  evidence: z.array(z.string().trim().min(1).max(300)).max(8).default([]),
});

/**
 * What would count, in a form the app can check.
 *
 * Optional: most priorities are a judgement and stating a number for them
 * would be false precision. Where one is countable — an exposure, a set
 * count — the app shows progress towards it during the week rather than
 * waiting for Sunday to ask whether it happened.
 *
 * Reaching the number is not the same as the training being good, and the
 * screen says so beside it.
 */
const goal = z.object({
  metric: z.enum(["working_sets", "exposures", "snatch_attempts"]),
  /** A muscle group slug for the first two; ignored for snatch attempts. */
  area: z.string().trim().max(60).nullish(),
  value: z.number().int().min(1).max(200),
});

const priority = z.object({
  rank: z.number().int().min(1).max(3),
  /** Filled once the priority is written into the register. */
  experiment_id: z.string().uuid().nullish(),
  workstream: z.enum(["snatch", "hypertrophy", "calisthenics"]),
  /** The exercise or muscle group it is about. */
  target: z.string().trim().min(1).max(80),
  observation: z.string().trim().min(1).max(600),
  recommendation: z.string().trim().min(1).max(600),
  /** What would show next week whether it happened, and whether it helped. */
  measurement: z.string().trim().min(1).max(600),
  /** Countable, where it is. Shown as progress during the week. */
  goal: goal.nullish(),
  /** A recovery or injury limit that bounds it, where one is recorded. */
  limit: z.string().trim().max(400).nullish(),
  level: z.enum(["high", "medium", "low"]).default("medium"),
});

/**
 * The two sentences read first. Optional, because a week may have neither,
 * and a standout invented to fill a card is worse than an empty one.
 */
const headline = z.object({
  title: z.string().trim().min(1).max(120),
  detail: z.string().trim().min(1).max(800),
  evidence: z.array(z.string().trim().min(1).max(300)).max(8).default([]),
});

export const WeeklyReportSubmission = z.object({
  /** The Monday. The endpoint checks it is one and derives the Sunday. */
  week_start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  report_markdown: z.string().trim().min(1).max(40000),
  performance_assessment: z.array(assessment).max(40).nullish(),
  previous_plan_evaluation: z.array(priorPlanItem).max(10).nullish(),
  next_week_priorities: z.array(priority).max(3).nullish(),
  /** What the report could not establish. Stated, because silence reads as fine. */
  verdict: z
    .object({ standout: headline.nullish(), warning: headline.nullish() })
    .nullish(),
  warnings: z.array(z.string().trim().min(1).max(400)).max(40).default([]),
  /**
   * Publish, or keep as a draft. A report that fails verification is stored
   * as a draft whatever this says — the database refuses the other case.
   */
  publish: z.boolean().default(true),
  /**
   * Supersede a reading published moments ago. Without it a second run
   * arriving on the heels of the first is treated as the retry it almost
   * certainly is, rather than as a second opinion.
   */
  force: z.boolean().default(false),
});

/** A retry landing later than this is a regeneration, not a duplicate. */
export const RETRY_WINDOW_MINUTES = 10;

export type WeeklyReportSubmission = z.infer<typeof WeeklyReportSubmission>;
export type Headline = z.infer<typeof headline>;
export type WeekVerdict = { standout?: Headline | null; warning?: Headline | null };
export type Assessment = z.infer<typeof assessment>;
export type PriorPlanItem = z.infer<typeof priorPlanItem>;
export type Priority = z.infer<typeof priority>;
export type PriorityGoal = z.infer<typeof goal>;

export type ReportStatus = "draft" | "published" | "superseded";

/** A stored report, as the page reads it. */
export interface CoachWeeklyReport {
  id: string;
  week_start: string;
  week_end: string;
  generated_at: string;
  report_version: number;
  status: ReportStatus;
  data_snapshot: unknown;
  performance_assessment: Assessment[] | null;
  previous_plan_evaluation: PriorPlanItem[] | null;
  next_week_priorities: Priority[] | null;
  verdict: WeekVerdict | null;
  report_markdown: string;
  warnings: string[];
  analysis_version: string;
  verifier_status: "passed" | "rejected" | null;
  unsourced_numbers: string[];
}

/** Monday of the ISO week containing this date. */
export function mondayOf(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  const iso = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - iso);
  return d.toISOString().slice(0, 10);
}

export function addDaysIso(date: string, days: number): string {
  return new Date(Date.parse(date) + days * 86400000).toISOString().slice(0, 10);
}
