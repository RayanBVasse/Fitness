import { NextResponse } from "next/server";
import { adminClient } from "@/lib/supabase";
import { composeWeekBrief } from "@/lib/weekBrief";
import { getWeekFacts } from "@/lib/weekFacts";
import { getPreviousReport } from "@/lib/queries";
import { getWeekAnalysis } from "@/lib/coach/weekAnalysisQuery";
import { redactDeep } from "@/lib/coach/verify";
import { ANALYSIS_VERSION, addDaysIso, mondayOf } from "@/lib/coach/report";
import { londonToday } from "@/lib/time";

/**
 * The week, as this app computed it.
 *
 * Whoever writes the report — the Coach here, or a scheduled task elsewhere —
 * reads the week through this, so there is one derivation of every figure
 * rather than one per writer. The same bundle is stored as the report's
 * `data_snapshot`, which is what lets an old report be read beside the
 * numbers it was written from.
 *
 * Third-party names are replaced with roles before anything leaves. The
 * athlete's own account of a week survives; the identification of other
 * people in it does not, because they are not users of this app and have
 * consented to nothing.
 *
 * Reading only. Nothing here writes.
 */

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const asked = new URL(request.url).searchParams.get("week");
  if (asked && !/^\d{4}-\d{2}-\d{2}$/.test(asked)) {
    return NextResponse.json({ ok: false, error: "week must be YYYY-MM-DD" }, { status: 422 });
  }

  // The week that has finished, unless one is named. On Sunday evening that
  // is the week being closed; on Monday it is the week just gone.
  const today = londonToday();
  const weekStart = asked ? mondayOf(asked) : mondayOf(addDaysIso(today, -1));
  const weekEnd = addDaysIso(weekStart, 6);

  // Sunday evening reads the week it is closing; every other day reads one
  // that is over. Stated, because a reader cannot tell from the dates alone
  // whether more is still to come.
  const weekComplete = weekEnd < today;

  if (weekStart > today) {
    return NextResponse.json(
      { ok: false, error: "That week has not happened yet." },
      { status: 422 },
    );
  }

  let db;
  try {
    db = adminClient();
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Database unavailable" },
      { status: 503 },
    );
  }

  const [facts, analysis, previous, people] = await Promise.all([
    getWeekFacts(weekStart),
    getWeekAnalysis(weekStart),
    getPreviousReport(weekStart),
    db.from("third_parties").select("alias, role").eq("is_active", true),
  ]);

  if (facts.error) {
    return NextResponse.json({ ok: false, error: facts.error }, { status: 500 });
  }

  const redactionList = people.data && people.data.length > 0 ? people.data : [];
  // The brief redacts as it composes; the raw facts beside it have not been
  // through anything yet, so the whole bundle goes through redactDeep below.
  const brief = composeWeekBrief(facts, redactionList);

  const bundle = {
    analysis_version: ANALYSIS_VERSION,
    week_start: weekStart,
    week_end: weekEnd,
    /** Monday to Sunday, always. Stated so a reader cannot assume otherwise. */
    boundaries: "Monday to Sunday, Europe/London",
    week_complete: weekComplete,
    reading_note: weekComplete
      ? null
      : `This week ends today. Anything trained later today is not in these figures.`,
    /**
     * Logged rows only. Reconstructed history is excluded from every weekly
     * figure rather than averaged into one, and the count of what was set
     * aside is given so its absence is visible.
     */
    provenance: "logged only; reconstructed rows are excluded and counted separately",
    facts,
    /**
     * The week against the week before it and the four before that: per
     * muscle group, per load, per skill variation, with the groups falling
     * short of their own established pattern flagged.
     *
     * It computes and does not conclude. "Improved" and "declined" mean
     * meaningfully, and no threshold here knows what that is — except
     * "insufficient", which is a fact about the record rather than a
     * judgement about training, and is determined.
     */
    analysis: analysis.analysis,
    brief_markdown: brief.text,
    previous_report: previous
      ? {
          week_start: previous.week_start,
          generated_at: previous.generated_at,
          priorities: previous.next_week_priorities ?? [],
        }
      : null,
  };

  const { value, count } = redactDeep(
    bundle,
    redactionList.length > 0 ? redactionList : undefined,
  );

  return NextResponse.json({ ok: true, ...value, redacted_names: count + brief.redactions });
}
