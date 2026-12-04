import { NextResponse } from "next/server";
import { adminClient } from "@/lib/supabase";
import { composeWeekBrief } from "@/lib/weekBrief";
import { getWeekFacts } from "@/lib/weekFacts";
import { getPreviousReport } from "@/lib/queries";
import { getWeekAnalysis } from "@/lib/coach/weekAnalysisQuery";
import { redactDeep, verifyAnswer } from "@/lib/coach/verify";
import {
  ADHERENCE_TO_FOLLOWED,
  ANALYSIS_VERSION,
  WeeklyReportSubmission,
  addDaysIso,
  mondayOf,
} from "@/lib/coach/report";
import { londonToday } from "@/lib/time";

/**
 * Publish a week's reading.
 *
 * The prose arrives from outside — the scheduled task writes it. Its
 * arithmetic does not arrive with it. This recomputes the week from the
 * training tables and runs every number in the submitted report against what
 * it found, using the verifier the Coach's own answers go through. A figure
 * that traces to nothing is not an editorial disagreement; it is a claim
 * about training that did not happen.
 *
 * A report that fails verification is stored as a draft, with the figures
 * that failed, and is not shown as the week's reading. The database refuses
 * to publish an unverified report whatever this handler decides, so the rule
 * holds even if this code is wrong.
 *
 * Regeneration supersedes rather than overwrites. The reading a week was
 * acted on with stays readable, because the recommendations in it were
 * followed or declined on the strength of it.
 */

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Malformed JSON" }, { status: 400 });
  }

  const parsed = WeeklyReportSubmission.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid report", detail: parsed.error.issues },
      { status: 422 },
    );
  }
  const input = parsed.data;

  const weekStart = mondayOf(input.week_start);
  const weekEnd = addDaysIso(weekStart, 6);
  const today = londonToday();

  if (weekStart !== input.week_start) {
    return NextResponse.json(
      { error: `week_start must be a Monday; ${input.week_start} is not.` },
      { status: 422 },
    );
  }
  // A week is read once it is over. Reading a week still being lived would
  // compare a part of it against whole ones.
  if (weekEnd >= today) {
    return NextResponse.json(
      { error: `The week ending ${weekEnd} is not finished yet.` },
      { status: 422 },
    );
  }

  let db;
  try {
    db = adminClient();
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Database unavailable" },
      { status: 503 },
    );
  }

  /* ---- the week, recomputed here ---------------------------------------- */
  const [facts, analysis, previous, people] = await Promise.all([
    getWeekFacts(weekStart),
    getWeekAnalysis(weekStart),
    getPreviousReport(weekStart),
    db.from("third_parties").select("alias, role").eq("is_active", true),
  ]);
  if (facts.error) {
    return NextResponse.json({ error: facts.error }, { status: 500 });
  }

  const redactionList = people.data && people.data.length > 0 ? people.data : [];
  const brief = composeWeekBrief(facts, redactionList);
  const snapshot = redactDeep(
    {
      analysis_version: ANALYSIS_VERSION,
      week_start: weekStart,
      week_end: weekEnd,
      facts,
      // The comparison the report was written from, kept with it. Without
      // this the figures verify against the week's raw rows but the
      // reasoning behind a verdict is gone.
      analysis: analysis.analysis,
      brief_markdown: brief.text,
      previous_report: previous
        ? { week_start: previous.week_start, priorities: previous.next_week_priorities ?? [] }
        : null,
    },
    redactionList.length > 0 ? redactionList : undefined,
  ).value;

  /* ---- every figure, against what the week actually holds ---------------- */
  //
  // The assessments and priorities are checked too, not only the prose: a
  // number in a measurable target is as much a claim as one in a sentence.
  const claimed = [
    input.report_markdown,
    ...(input.performance_assessment ?? []).flatMap((a) => [a.statement, ...a.evidence]),
    ...(input.previous_plan_evaluation ?? []).map((p) =>
      [p.statement, p.outcome, p.note].filter(Boolean).join(" "),
    ),
    ...(input.next_week_priorities ?? []).map((p) =>
      [p.observation, p.recommendation, p.measurement, p.limit].filter(Boolean).join(" "),
    ),
    ...input.warnings,
  ].join("\n\n");

  // The dates of the week itself are fair game: a report about the week of
  // 24 November may say so without that being an unsourced measurement.
  const check = verifyAnswer(claimed, [snapshot], `${weekStart} ${weekEnd}`);
  const verifierStatus = check.ok ? "passed" : "rejected";
  const status = check.ok && input.publish ? "published" : "draft";

  /* ---- a new version, beside the ones before it -------------------------- */
  const { data: existing, error: readError } = await db
    .from("coach_weekly_reports")
    .select("id, report_version, status")
    .eq("week_start", weekStart)
    .order("report_version", { ascending: false });
  if (readError) {
    return NextResponse.json({ error: readError.message }, { status: 500 });
  }

  const version = (existing?.[0]?.report_version ?? 0) + 1;

  // The published one steps aside first, so the index enforcing one per week
  // is never asked to hold two at once.
  if (status === "published") {
    const live = (existing ?? []).filter((row) => row.status === "published");
    if (live.length > 0) {
      const { error } = await db
        .from("coach_weekly_reports")
        .update({ status: "superseded" })
        .in(
          "id",
          live.map((row) => row.id),
        );
      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
    }
  }

  /* ---- the priorities go into the register, not beside it ---------------- */
  //
  // Follow-through already lives there, and two homes for one recommendation
  // drift. The report keeps the ranking and points at the rows.
  //
  // Done before the report is stored, so the ids written into it are real. A
  // register that refused the write leaves no report claiming otherwise.
  let priorities = input.next_week_priorities ?? null;

  if (status === "published") {
    // What last week asked for, answered. Five readings collapse onto the
    // four the register holds; the fuller one stays in the report.
    for (const item of input.previous_plan_evaluation ?? []) {
      if (!item.experiment_id) continue;
      const { error } = await db
        .from("experiments")
        .update({
          followed: ADHERENCE_TO_FOLLOWED[item.adherence],
          outcome_note: item.outcome ?? item.note ?? null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", item.experiment_id);
      if (error) {
        return NextResponse.json(
          { error: `Could not record follow-through: ${error.message}` },
          { status: 500 },
        );
      }
    }

    if (priorities && priorities.length > 0) {
      const written = [];
      for (const p of priorities) {
        if (p.experiment_id) {
          written.push(p);
          continue;
        }
        const { data, error } = await db
          .from("experiments")
          .insert({
            kind: "recommendation",
            title: p.target,
            statement: p.recommendation,
            measurement: p.measurement,
            // What counts as a comparable observation. Without it a register
            // entry is a wish.
            comparison: p.observation,
            workstream: p.workstream,
            // Live from the Monday after the week it was written about.
            status: "collecting",
            started_on: addDaysIso(weekEnd, 1),
            followed: "not_yet",
          })
          .select("id")
          .single();
        if (error) {
          return NextResponse.json(
            { error: `Could not record priority ${p.rank}: ${error.message}` },
            { status: 500 },
          );
        }
        written.push({ ...p, experiment_id: data.id });
      }
      priorities = written;
    }
  }

  const { data, error } = await db
    .from("coach_weekly_reports")
    .insert({
      week_start: weekStart,
      week_end: weekEnd,
      report_version: version,
      status,
      data_snapshot: snapshot,
      performance_assessment: input.performance_assessment ?? null,
      previous_plan_evaluation: input.previous_plan_evaluation ?? null,
      next_week_priorities: priorities,
      report_markdown: input.report_markdown,
      warnings: input.warnings,
      analysis_version: ANALYSIS_VERSION,
      verifier_status: verifierStatus,
      unsourced_numbers: check.unsourced,
    })
    .select("id, week_start, report_version, status")
    .single();
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    report: data,
    verifier: { status: verifierStatus, unsourced: check.unsourced },
    published: status === "published",
    // Said plainly rather than left to be inferred from `published`.
    message: check.ok
      ? status === "published"
        ? "Published."
        : "Verified, and kept as a draft because publish was false."
      : `Kept as a draft: ${check.unsourced.length} figure${
          check.unsourced.length === 1 ? "" : "s"
        } in the report trace to nothing in the week's records (${check.unsourced.join(", ")}).`,
  });
}
