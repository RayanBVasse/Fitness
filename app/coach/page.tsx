import { randomUUID } from "node:crypto";
import { CoachChat } from "@/components/coach/CoachChat";
import { CoachReports } from "@/components/coach/CoachReports";
import { CoachReviewPanel } from "@/components/notes/CoachReviewPanel";
import { ExperimentRegister } from "@/components/progress/ExperimentRegister";
import { Card } from "@/components/ui";
import { composeMonthBrief } from "@/lib/monthBrief";
import { getMonthFacts, previousMonth } from "@/lib/monthFacts";
import {
  getExperiments,
  getLiveFindings,
  getPublishedReports,
  getReferenceData,
  readReview,
} from "@/lib/queries";
import { getWeekAnalysis } from "@/lib/coach/weekAnalysisQuery";
import { measureGoal, type GoalProgress } from "@/lib/coach/weekAnalysis";
import { addDaysIso, mondayOf } from "@/lib/coach/report";
import { londonTime, londonToday } from "@/lib/time";

export const dynamic = "force-dynamic";

/**
 * The Coach: the record of what each week was read as, and the conversation
 * about it.
 *
 * The reviews come first. They are the part that persists and the part that
 * next Sunday is checked against; the chat is where a question about them
 * gets asked, and it keeps working exactly as it did.
 *
 * The register and the monthly reviews moved here from Progress. Both are
 * readings rather than measurements — a hypothesis is something made of the
 * numbers, not one of them — and they were sitting on the page that counts.
 */
export default async function CoachPage() {
  const today = londonToday();
  // The last Monday that has a finished week behind it.
  const lastFinishedWeek = mondayOf(addDaysIso(mondayOf(today), -1));
  const [reports, experiments, reference, findings] = await Promise.all([
    getPublishedReports(),
    getExperiments(),
    getReferenceData(),
    getLiveFindings(),
  ]);
  const latest = reports[0] ?? null;

  // The month underway and the one before it: the pair you would be writing
  // about, since a monthly review is written looking back.
  const months = await Promise.all(
    [today.slice(0, 7), previousMonth(today.slice(0, 7))].map(async (month) => {
      const facts = await getMonthFacts(month);
      return {
        month,
        label: facts.label,
        brief: composeMonthBrief(facts, reference.thirdParties).text,
        review: await readReview("month", month),
      };
    }),
  );

  /**
   * How this week is going against what was asked for.
   *
   * The week being lived, not the week that was reported: a priority is for
   * acting on between Monday and Sunday, and a figure that only appears
   * afterwards is a verdict rather than a prompt.
   *
   * Only read when something countable was actually set, because it costs
   * three window reads and most priorities are a judgement rather than a
   * number.
   */
  const goals = (latest?.next_week_priorities ?? []).filter((p) => p.goal);
  let progress: Record<number, GoalProgress> = {};
  if (goals.length > 0) {
    const { analysis } = await getWeekAnalysis(mondayOf(today));
    if (analysis) {
      progress = Object.fromEntries(
        goals.map((p) => [p.rank, measureGoal(p.goal!, analysis)]),
      );
    }
  }

  return (
    <div className="mx-auto max-w-[900px] space-y-3.5 pt-5">
      <header>
        <h1 className="text-[26px] font-extrabold leading-tight">Coach</h1>
        <p className="mt-0.5 text-sm text-text-dim">
          What each week was read as, what was asked for, and what happened.
        </p>
      </header>

      <CoachReports
        reports={reports}
        lastFinishedWeek={lastFinishedWeek}
        progress={progress}
        findings={findings}
        // A fresh conversation per visit, as before; history lives in
        // coach_messages and a conversation picker is still to come.
        ask={<CoachChat conversationId={randomUUID()} />}
        register={
          <Card>
            <ExperimentRegister experiments={experiments} today={today} />
          </Card>
        }
        months={months.map((m) => (
          <Card key={m.month}>
            <CoachReviewPanel
              scope="month"
              periodKey={m.month}
              label={m.label}
              content={m.review?.content ?? null}
              updatedAt={m.review ? londonTime(m.review.updated_at) : null}
              brief={m.brief}
              canWrite
            />
          </Card>
        ))}
      />
    </div>
  );
}
