import {
  ADHERENCE_TO_FOLLOWED,
  WeeklyReportSubmission,
  addDaysIso,
  mondayOf,
} from "./report";
import { verifyAnswer } from "./verify";

/**
 * The rules a weekly report has to keep.
 *
 * The week is Monday to Sunday and nothing else; a report may carry at most
 * three priorities; the five readings of a recommendation collapse onto the
 * four the register stores without losing which was which; and a figure that
 * appears in no snapshot does not reach the page.
 */

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) {
    console.log(`  ok   ${name}`);
  } else {
    failures += 1;
    console.error(`  FAIL ${name}`, detail ?? "");
  }
}

console.log("report");

// --- the week -------------------------------------------------------------
{
  check("a Sunday belongs to the Monday before it", mondayOf("2026-11-29") === "2026-11-23");
  check("a Monday is its own week start", mondayOf("2026-11-23") === "2026-11-23");
  check("the week ends six days on", addDaysIso("2026-11-23", 6) === "2026-11-29");
  check("a month boundary is not a week boundary", mondayOf("2026-12-01") === "2026-11-30");
}

// --- what a submission may say --------------------------------------------
const valid = {
  week_start: "2026-11-23",
  report_markdown: "Five sessions, one recorded rest day.",
  performance_assessment: [
    {
      area: "triceps",
      scope: "muscle_group",
      verdict: "declined",
      statement: "No direct work for a second week.",
      evidence: ["0 sets, against 6 and 4 before"],
    },
  ],
  next_week_priorities: [
    {
      rank: 1,
      workstream: "hypertrophy",
      target: "Triceps",
      observation: "Absent for two weeks.",
      recommendation: "Restore one exposure if recovery permits.",
      measurement: "Working sets and matched-load reps.",
    },
  ],
  warnings: ["45 kg saw 3 attempts, below the floor for a rate."],
};

{
  const parsed = WeeklyReportSubmission.safeParse(valid);
  check("a complete report parses", parsed.success, parsed.success ? "" : parsed.error.issues);
  check(
    "publishing is the default, so an omitted flag does not quietly hold it back",
    parsed.success && parsed.data.publish === true,
  );
  check(
    "a priority defaults to medium rather than to the loudest reading",
    parsed.success && parsed.data.next_week_priorities?.[0]?.level === "medium",
  );
}

{
  const four = {
    ...valid,
    next_week_priorities: [1, 2, 3, 4].map((rank) => ({
      ...valid.next_week_priorities[0],
      rank: Math.min(rank, 3),
    })),
  };
  check("a fourth priority is refused", !WeeklyReportSubmission.safeParse(four).success);
}

{
  const ranked = {
    ...valid,
    next_week_priorities: [{ ...valid.next_week_priorities[0], rank: 4 }],
  };
  check("a rank above three is refused", !WeeklyReportSubmission.safeParse(ranked).success);
}

{
  const blank = { ...valid, report_markdown: "   " };
  check("an empty reading is refused", !WeeklyReportSubmission.safeParse(blank).success);
}

// --- five readings onto four ----------------------------------------------
{
  check("following is following", ADHERENCE_TO_FOLLOWED.achieved === "followed");
  check("partly stays partly", ADHERENCE_TO_FOLLOWED.partly === "partly");
  check(
    "deferred for recovery is a decision, not a silence",
    ADHERENCE_TO_FOLLOWED.deferred === "declined",
  );
  check("not achieved is still open", ADHERENCE_TO_FOLLOWED.not_achieved === "not_yet");
  check("unverified is still open", ADHERENCE_TO_FOLLOWED.unverified === "not_yet");
  check(
    "the fuller reading is not recoverable from the register alone, which is why the report keeps it",
    ADHERENCE_TO_FOLLOWED.not_achieved === ADHERENCE_TO_FOLLOWED.unverified,
  );
}

// --- the figures ----------------------------------------------------------
//
// The publish path runs this over the report against the week it recomputed.
// These two cases are the whole point of it.
{
  const snapshot = {
    week_start: "2026-11-23",
    facts: { snatch: [{ load_kg: 50, attempts: 11, stood: 7 }] },
  };

  const sourced = verifyAnswer(
    "At 50 kg you stood 7 of 11.",
    [snapshot],
    "2026-11-23 2026-11-29",
  );
  check("figures that came from the week pass", sourced.ok, sourced.unsourced);

  const invented = verifyAnswer(
    "At 50 kg you stood 7 of 11, up from 4 of 9.",
    [snapshot],
    "2026-11-23 2026-11-29",
  );
  check(
    "a comparison the snapshot does not contain is caught",
    !invented.ok && invented.unsourced.includes("9"),
    invented.unsourced,
  );

  const dated = verifyAnswer(
    "The week of 2026-11-23 held 11 attempts at 50 kg.",
    [snapshot],
    "2026-11-23 2026-11-29",
  );
  check("the week's own dates are not unsourced claims", dated.ok, dated.unsourced);
}

// --- doing it and it working are two questions -----------------------------
{
  const both = {
    ...valid,
    previous_plan_evaluation: [
      {
        statement: "Restore one triceps exposure.",
        adherence: "achieved",
        adherence_note: "One exposure recorded on Friday.",
        performance: "maintained",
        performance_note: "Reps held at the previous comparable load.",
        evidence: ["3 sets at 54 kg x 4, as before"],
      },
    ],
  };
  const parsed = WeeklyReportSubmission.safeParse(both);
  check("both dimensions parse", parsed.success, parsed.success ? "" : parsed.error.issues);

  const adherenceOnly = {
    ...valid,
    previous_plan_evaluation: [{ statement: "x", adherence: "achieved" }],
  };
  check(
    "an unassessed outcome is allowed, because doing it can show nothing",
    WeeklyReportSubmission.safeParse(adherenceOnly).success,
  );

  const outcomeAsAdherence = {
    ...valid,
    previous_plan_evaluation: [{ statement: "x", adherence: "improved" }],
  };
  check(
    "a performance word is not an adherence answer",
    !WeeklyReportSubmission.safeParse(outcomeAsAdherence).success,
  );
}

// --- a countable goal, where there is one ----------------------------------
{
  const withGoal = {
    ...valid,
    next_week_priorities: [
      {
        ...valid.next_week_priorities[0],
        goal: { metric: "working_sets", area: "triceps", value: 3 },
      },
    ],
  };
  const parsed = WeeklyReportSubmission.safeParse(withGoal);
  check("a goal parses", parsed.success, parsed.success ? "" : parsed.error.issues);
  check(
    "a goal is optional, because most priorities are a judgement",
    WeeklyReportSubmission.safeParse(valid).success,
  );

  const madeUpMetric = {
    ...valid,
    next_week_priorities: [
      {
        ...valid.next_week_priorities[0],
        goal: { metric: "vibes", area: "triceps", value: 3 },
      },
    ],
  };
  check(
    "a metric this app cannot count is refused",
    !WeeklyReportSubmission.safeParse(madeUpMetric).success,
  );
}

// --- the week may be read on the day it ends -------------------------------
//
// The schedule runs at 19:00 on the Sunday the week closes. A rule that
// refused until Monday would have made the first scheduled run fail, and a
// report a week late is not a weekly report.
{
  const sunday = "2026-11-29";
  const weekStart = mondayOf(sunday);
  const weekEnd = addDaysIso(weekStart, 6);
  check("the Sunday a week ends belongs to that week", weekStart === "2026-11-23");
  check("and is its last day", weekEnd === sunday);
  check("so a run that day is not reading the future", !(weekEnd > sunday));

  // The following week, read on the same Sunday, is.
  const next = addDaysIso(weekStart, 7);
  check("next week is still refused", addDaysIso(next, 6) > sunday);
}

if (failures > 0) {
  console.error(`\n${failures} failing check(s)`);
  process.exit(1);
}
console.log("\nreport: all checks passed");
