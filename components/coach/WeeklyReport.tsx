"use client";

import { Card, SectionTitle } from "@/components/ui";
import { wsColour } from "@/components/ui";
import {
  ADHERENCE_LABELS,
  VERDICT_LABELS,
  type CoachWeeklyReport,
  type Headline,
  type Verdict,
} from "@/lib/coach/report";
import type { GoalProgress } from "@/lib/coach/weekAnalysis";
import { longDate } from "@/lib/time";

/**
 * One week's reading.
 *
 * Priorities first, because they are the part you act on all week; the
 * assessment behind them is what you check them against on Sunday. The
 * ticket lists the review before the focus, and reading order on a page you
 * open on a Wednesday is not the order of a document.
 *
 * A verdict is shown with what it rests on. "Insufficient data" is a verdict
 * and is drawn like one, not as a gap — a muscle group with no comparable
 * observation is a fact about the week's record, not about the muscle.
 */

const VERDICT_TONE: Record<Verdict, string> = {
  improved: "var(--stood)",
  maintained: "var(--text-dim)",
  declined: "var(--missed)",
  insufficient: "var(--text-faint)",
};

export function WeeklyReport({
  report,
  progress = {},
}: {
  report: CoachWeeklyReport;
  /** Only given for the current report: progress through the live week. */
  progress?: Record<number, GoalProgress>;
}) {
  const priorities = report.next_week_priorities ?? [];
  const assessments = report.performance_assessment ?? [];
  const prior = report.previous_plan_evaluation ?? [];
  const workstreams = assessments.filter((a) => a.scope === "workstream");
  const groups = assessments.filter((a) => a.scope === "muscle_group");

  return (
    <div className="space-y-3.5">
      {/* ---- what to do about it ----------------------------------------- */}
      {priorities.length > 0 ? (
        <Card style={{ background: "var(--note-bg)", borderColor: "var(--note-border)" }}>
          <SectionTitle aside={`week of ${longDate(report.week_start)}`}>
            Next week&rsquo;s focus
          </SectionTitle>
          <ol className="space-y-3">
            {[...priorities]
              .sort((a, b) => a.rank - b.rank)
              .map((p) => (
                <li key={p.rank} className="border-t border-border pt-2.5 first:border-t-0 first:pt-0">
                  <div className="flex flex-wrap items-baseline gap-2">
                    <span
                      className="text-[11px] font-bold uppercase tracking-wide"
                      style={{ color: wsColour(p.workstream) }}
                    >
                      {p.rank}. {p.target}
                    </span>
                    <span className="text-[10px] uppercase tracking-wide text-text-faint">
                      {p.workstream} · {p.level} priority
                    </span>
                  </div>
                  <p className="mt-1 text-sm leading-snug">{p.recommendation}</p>
                  <p className="mt-1 text-[11px] leading-snug text-text-dim">
                    {p.observation}
                  </p>
                  <p className="mt-1 text-[11px] leading-snug text-text-faint">
                    Measured by: {p.measurement}
                  </p>
                  {p.limit ? (
                    <p className="mt-0.5 text-[11px] leading-snug" style={{ color: "var(--missed)" }}>
                      Bounded by: {p.limit}
                    </p>
                  ) : null}
                  <Towards progress={progress[p.rank]} />
                </li>
              ))}
          </ol>
          <p className="mt-3 text-[10px] leading-snug text-text-faint">
            Adaptable priorities, not prescriptions. A week that departs from them is a question
            worth asking, never a failing.
          </p>
        </Card>
      ) : null}

      {/* ---- the two sentences read first ---------------------------------- */}
      {report.verdict?.standout || report.verdict?.warning ? (
        <div className="grid grid-cols-1 gap-3.5 min-[700px]:grid-cols-2">
          {report.verdict.standout ? (
            <Headlined
              label="Standout"
              tone="var(--stood)"
              headline={report.verdict.standout}
            />
          ) : null}
          {report.verdict.warning ? (
            <Headlined
              label="Principal warning"
              tone="var(--missed)"
              headline={report.verdict.warning}
            />
          ) : null}
        </div>
      ) : null}

      {/* ---- how the week went -------------------------------------------- */}
      {workstreams.length > 0 ? (
        <Card>
          <SectionTitle>Workstreams</SectionTitle>
          <ul className="space-y-2.5">
            {workstreams.map((a) => (
              <Assessed key={a.area} {...a} />
            ))}
          </ul>
        </Card>
      ) : null}

      {groups.length > 0 ? (
        <Card>
          <SectionTitle aside="each read on its own">Muscle groups</SectionTitle>
          <ul className="space-y-2.5">
            {groups.map((a) => (
              <Assessed key={a.area} {...a} />
            ))}
          </ul>
        </Card>
      ) : null}

      {/* ---- what was asked for last week, and what happened --------------- */}
      {prior.length > 0 ? (
        <Card>
          <SectionTitle aside="last week&rsquo;s priorities">Asked for, and done</SectionTitle>
          <ul className="space-y-2.5">
            {prior.map((p, index) => (
              <li key={index} className="border-t border-border pt-2.5 first:border-t-0 first:pt-0">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-sm font-semibold">{p.statement}</span>
                  <span
                    className="shrink-0 text-[11px] font-bold uppercase tracking-wide"
                    style={{
                      color:
                        p.adherence === "achieved"
                          ? "var(--stood)"
                          : p.adherence === "not_achieved"
                            ? "var(--missed)"
                            : "var(--text-dim)",
                    }}
                  >
                    {ADHERENCE_LABELS[p.adherence]}
                  </span>
                </div>
                {p.adherence_note ? (
                  <p className="mt-1 text-[11px] leading-snug text-text-faint">
                    {p.adherence_note}
                  </p>
                ) : null}

                {/* The second question, and the one usually skipped: doing
                    what was asked and it having helped are independent, and
                    an exposure met is not a performance improved. */}
                <div className="mt-1.5 flex flex-wrap items-baseline justify-between gap-2 border-t border-border pt-1.5">
                  <span className="text-[11px] uppercase tracking-wide text-text-faint">
                    Performance
                  </span>
                  <span
                    className="text-[11px] font-bold uppercase tracking-wide"
                    style={{
                      color: p.performance
                        ? VERDICT_TONE[p.performance]
                        : "var(--text-faint)",
                    }}
                  >
                    {p.performance ? VERDICT_LABELS[p.performance] : "Not assessed"}
                  </span>
                </div>
                {p.performance_note ? (
                  <p className="mt-0.5 text-[11px] leading-snug text-text-dim">
                    {p.performance_note}
                  </p>
                ) : null}
                {p.evidence.length > 0 ? (
                  <ul className="tnum mt-1 space-y-0.5 text-[11px] leading-snug text-text-faint">
                    {p.evidence.map((e, i) => (
                      <li key={i}>· {e}</li>
                    ))}
                  </ul>
                ) : null}
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      {/* ---- the reading in full ------------------------------------------- */}
      <Card>
        <SectionTitle
          aside={`v${report.report_version} · ${report.analysis_version}`}
        >
          The week in full
        </SectionTitle>
        <Narrative text={report.report_markdown} />
      </Card>

      {report.warnings.length > 0 ? (
        <Card>
          <SectionTitle tone="var(--missed)">What this could not establish</SectionTitle>
          <ul className="space-y-1 text-[12px] leading-snug text-text-dim">
            {report.warnings.map((w, index) => (
              <li key={index}>· {w}</li>
            ))}
          </ul>
        </Card>
      ) : null}
    </div>
  );
}

/**
 * How far through a countable goal this week is.
 *
 * A bar and a count, and a line saying what the count is not: three sets
 * done is three sets done, and whether they were worth doing is a different
 * question that no number here answers.
 */
function Towards({ progress }: { progress?: GoalProgress }) {
  if (!progress) return null;

  if (!progress.measurable) {
    return (
      <p className="mt-1 text-[11px] leading-snug text-text-faint">
        This week&rsquo;s progress cannot be counted: nothing in the record matches{" "}
        {progress.area ?? "the named area"}.
      </p>
    );
  }

  const share = Math.min(progress.done / progress.of, 1);
  const unit =
    progress.metric === "exposures"
      ? progress.done === 1
        ? "exposure"
        : "exposures"
      : progress.metric === "snatch_attempts"
        ? "attempts"
        : "sets";

  return (
    <div className="mt-1.5">
      <div
        className="h-1.5 w-full overflow-hidden rounded-full"
        style={{ background: "rgb(60 45 0 / .12)" }}
      >
        <div
          className="h-1.5 rounded-full"
          style={{
            width: `${Math.max(share * 100, progress.done > 0 ? 4 : 0)}%`,
            background: share >= 1 ? "var(--stood)" : "var(--accent)",
          }}
        />
      </div>
      <p className="tnum mt-0.5 text-[11px] text-text-dim">
        {progress.done} of {progress.of} {unit} so far this week
        <span className="text-text-faint">
          {" "}
          · counted, not judged
        </span>
      </p>
    </div>
  );
}

function Headlined({
  label,
  tone,
  headline,
}: {
  label: string;
  tone: string;
  headline: Headline;
}) {
  return (
    <Card style={{ borderColor: tone }}>
      <SectionTitle tone={tone}>{label}</SectionTitle>
      <p className="text-sm font-semibold leading-snug">{headline.title}</p>
      <p className="mt-1 text-[12px] leading-snug text-text-dim">{headline.detail}</p>
      {headline.evidence.length > 0 ? (
        <ul className="tnum mt-1.5 space-y-0.5 text-[11px] leading-snug text-text-faint">
          {headline.evidence.map((e, index) => (
            <li key={index}>· {e}</li>
          ))}
        </ul>
      ) : null}
    </Card>
  );
}

/**
 * The narrative, whole, in the sections it wrote itself.
 *
 * Split on its own `##` headings rather than on fields the writer had to
 * fill in separately: the report already has a structure, and asking for it
 * twice is how the two drift apart. Everything before the first heading
 * stays open as the lead; the rest collapse, because a week is read at a
 * glance on a Wednesday and in full on a Sunday.
 *
 * Nothing is dropped. A report with no headings at all renders as one piece.
 */
function Narrative({ text }: { text: string }) {
  const parts = text.split(/\n(?=##\s)/);
  const lead = parts[0]?.startsWith("##") ? null : parts.shift() ?? null;

  return (
    <div className="space-y-2">
      {lead ? <Prose text={lead} /> : null}
      {parts.map((part, index) => {
        const heading = part.match(/^##+\s+([^\n]*)/);
        const body = part.slice(heading?.[0].length ?? 0).trim();
        return (
          <details
            key={index}
            open={index === 0}
            className="rounded-[var(--radius)] border border-border"
          >
            <summary className="cursor-pointer px-3 py-2 text-sm font-semibold">
              {heading?.[1]?.replace(/^\d+\.\s*/, "") ?? `Section ${index + 1}`}
            </summary>
            <div className="border-t border-border px-3 py-2">
              <Prose text={body} />
            </div>
          </details>
        );
      })}
    </div>
  );
}

/**
 * The report's own prose.
 *
 * Headings are drawn as headings rather than left as hashes. This is not a
 * markdown renderer and does not pretend to be one — the report's structure
 * is in the sections above it, and this is the paragraph underneath.
 */
function Prose({ text }: { text: string }) {
  return (
    <div className="space-y-2 text-sm leading-relaxed">
      {text.split(/\n{2,}/).map((block, index) => {
        const heading = block.match(/^(#{1,6})\s+([^]*)$/);
        if (heading) {
          return (
            <p
              key={index}
              className="font-bold"
              style={{ fontSize: heading[1].length <= 2 ? "15px" : "13px" }}
            >
              {heading[2].trim()}
            </p>
          );
        }
        return (
          <p key={index} className="whitespace-pre-wrap">
            {block}
          </p>
        );
      })}
    </div>
  );
}

function Assessed({
  area,
  verdict,
  statement,
  evidence,
}: {
  area: string;
  verdict: Verdict;
  statement: string;
  evidence: string[];
}) {
  return (
    <li className="border-t border-border pt-2.5 first:border-t-0 first:pt-0">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-sm font-semibold capitalize">{area.replace(/_/g, " ")}</span>
        <span
          className="shrink-0 text-[11px] font-bold uppercase tracking-wide"
          style={{ color: VERDICT_TONE[verdict] }}
        >
          {VERDICT_LABELS[verdict]}
        </span>
      </div>
      <p className="mt-1 text-[12px] leading-snug text-text-dim">{statement}</p>
      {evidence.length > 0 ? (
        <ul className="tnum mt-1 space-y-0.5 text-[11px] leading-snug text-text-faint">
          {evidence.map((e, index) => (
            <li key={index}>· {e}</li>
          ))}
        </ul>
      ) : null}
    </li>
  );
}
