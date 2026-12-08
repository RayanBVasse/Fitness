"use client";

import { useState, useTransition } from "react";
import { Card, Empty, SectionTitle } from "@/components/ui";
import { WeeklyReport } from "@/components/coach/WeeklyReport";
import { WeekPreview } from "@/components/coach/WeekPreview";
import { IntelligencePanel } from "@/components/coach/IntelligencePanel";
import type { WeekAnalysis } from "@/lib/coach/weekAnalysis";
import type { CoachWeeklyReport } from "@/lib/coach/report";
import type { CoachFinding } from "@/lib/queries";
import type { GoalProgress } from "@/lib/coach/weekAnalysis";
import { longDate } from "@/lib/time";

/**
 * The weekly reviews: the current one, and the archive beside it.
 *
 * Three tabs, and the admin panel is not one of them. The page is for
 * receiving coaching, not for submitting payloads: publishing a reading is
 * something that happens once a week, behind a disclosure, while the focus
 * and the review are what the page is open for the rest of the time.
 *
 * Reports are not generated here. They are written against the week's facts
 * and published through /api/coach/weekly-report, which recomputes those
 * facts and refuses anything whose figures trace to nothing. This screen
 * reads what survived that.
 *
 * Until the first report exists, the honest thing to show is that none does
 * — not an empty dashboard implying a week with nothing in it.
 */

type Tab = "overview" | "archive" | "register" | "ask";

const TABS: { key: Tab; label: string }[] = [
  { key: "overview", label: "Overview" },
  { key: "archive", label: "Archive" },
  { key: "register", label: "Register" },
  { key: "ask", label: "Ask coach" },
];

export function CoachReports({
  reports,
  lastFinishedWeek,
  ask,
  progress,
  register,
  months,
  findings,
}: {
  reports: CoachWeeklyReport[];
  /** The Monday of the most recent week that has finished. */
  lastFinishedWeek: string;
  /** The conversational coach, unchanged, rendered into its own tab. */
  ask: React.ReactNode;
  /** This week against the latest report's countable goals, by rank. */
  progress: Record<number, GoalProgress>;
  /**
   * The register, and the monthly reviews, both of which used to sit on
   * Progress. They are coaching rather than measurement: a hypothesis is a
   * reading of the numbers, not one of them.
   */
  register: React.ReactNode;
  months: React.ReactNode;
  /** The intelligence panel's live run. Provisional, and not priorities. */
  findings: CoachFinding[];
}) {
  const [tab, setTab] = useState<Tab>("overview");
  const [week, setWeek] = useState<string | null>(reports[0]?.week_start ?? null);
  const latest = reports[0] ?? null;
  const showing = reports.find((r) => r.week_start === week) ?? latest;

  return (
    <>
      <div role="tablist" aria-label="Coach" className="grid grid-cols-2 gap-2 min-[560px]:grid-cols-4">
        {TABS.map(({ key, label }) => {
          const on = tab === key;
          return (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => setTab(key)}
              className="h-[42px] rounded-xl border px-1 text-sm font-bold"
              style={
                on
                  ? {
                      background: "var(--accent)",
                      borderColor: "var(--accent)",
                      color: "var(--accent-text)",
                    }
                  : {
                      background: "var(--surface-2)",
                      borderColor: "var(--border)",
                      color: "var(--text-dim)",
                    }
              }
            >
              {label}
            </button>
          );
        })}
      </div>

      {/* Above the week's reading, because it is the part that changes
          between Sundays: the reading is written once and this is read
          against the days since. */}
      {tab === "overview" ? <IntelligencePanel findings={findings} /> : null}

      {tab === "overview" ? (
        latest ? (
          <WeeklyReport report={latest} progress={progress} />
        ) : (
          <Card>
            <SectionTitle>Weekly review</SectionTitle>
            <Empty>
              No week has been read yet. The first report covers the week of{" "}
              {longDate(lastFinishedWeek)}.
            </Empty>
          </Card>
        )
      ) : null}

      {tab === "archive" ? (
        <>
          <Card>
            <SectionTitle aside={`${reports.length} read`}>Published weeks</SectionTitle>
            {reports.length === 0 ? (
              <Empty>Nothing published yet.</Empty>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {reports.map((r) => {
                  const on = r.week_start === showing?.week_start;
                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setWeek(r.week_start)}
                      aria-pressed={on}
                      className="tnum min-h-[34px] rounded-full border px-3 text-xs font-semibold"
                      style={{
                        borderColor: on ? "var(--accent)" : "var(--border)",
                        color: on ? "var(--accent)" : "var(--text-dim)",
                        background: on ? "var(--surface-2)" : "transparent",
                      }}
                    >
                      {longDate(r.week_start)}
                    </button>
                  );
                })}
              </div>
            )}
          </Card>
          {showing ? <WeeklyReport report={showing} /> : null}

          {/* The months, beneath the weeks they cover. A month is not seven
              days concatenated and is written looking back, so it reads as
              its own thing rather than as a summary of the list above. */}
          {months}
        </>
      ) : null}

      {tab === "register" ? register : null}

      {tab === "ask" ? (
        <Card>
          <SectionTitle aside="not stored against a week">Ask your coach</SectionTitle>
          {ask}
        </Card>
      ) : null}

      {/* Out of the way of the coaching, on every tab: publishing is a thing
          that happens once a week, and it was taking the top of the page. */}
      <details className="rounded-[var(--radius)] border border-border bg-surface">
        <summary className="cursor-pointer px-4 py-3 text-[11px] font-bold uppercase tracking-[0.08em] text-text-dim">
          Report administration
        </summary>
        <div className="border-t border-border px-4 pb-4">
          <Workbench lastFinishedWeek={lastFinishedWeek} />
        </div>
      </details>
    </>
  );
}

/**
 * The manual path, until the Sunday schedule runs itself.
 *
 * Two halves, in the order they happen: take the week's facts out, put a
 * reading back in. The facts come from the same endpoint the scheduled task
 * will read, so what is rehearsed here is the path that will run on its own.
 */
function Workbench({ lastFinishedWeek }: { lastFinishedWeek: string }) {
  const [week, setWeek] = useState(lastFinishedWeek);
  const [payload, setPayload] = useState("");
  const [preview, setPreview] = useState<WeekAnalysis | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();

  /**
   * The week, read and shown.
   *
   * Shown as well as copied, because a week that is thin on comparable
   * observations produces a thin report, and that is worth seeing before the
   * report is written rather than inferred from it afterwards.
   */
  function fetchFacts() {
    setError(null);
    setMessage(null);
    start(async () => {
      try {
        const response = await fetch(`/api/coach/week-facts?week=${week}`, {
          cache: "no-store",
        });
        const body = await response.json();
        if (!response.ok) throw new Error(body?.error ?? `Failed (${response.status})`);
        setPreview((body.analysis as WeekAnalysis | null) ?? null);
        await navigator.clipboard.writeText(JSON.stringify(body, null, 2));
        setMessage(
          `The week of ${longDate(body.week_start)} is on your clipboard` +
            `${body.redacted_names > 0 ? `, with ${body.redacted_names} name${body.redacted_names === 1 ? "" : "s"} replaced by a role` : ""}.`,
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    });
  }

  function publish() {
    setError(null);
    setMessage(null);
    let parsed: unknown;
    try {
      parsed = JSON.parse(payload);
    } catch {
      setError("That is not JSON. Paste the report object the Coach produced.");
      return;
    }
    start(async () => {
      try {
        const response = await fetch("/api/coach/weekly-report", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ week_start: week, ...(parsed as object) }),
          cache: "no-store",
        });
        const body = await response.json();
        if (!response.ok) throw new Error(body?.error ?? `Failed (${response.status})`);
        setMessage(body.message);
        if (body.published) {
          setPayload("");
          // The page is a server component; a reload is how it picks the
          // new reading up.
          window.location.reload();
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    });
  }

  return (
    <div className="mt-2 space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor="report-week" className="text-[11px] text-text-faint">
          Week beginning
        </label>
        <input
          id="report-week"
          type="date"
          value={week}
          max={lastFinishedWeek}
          onChange={(event) => setWeek(event.target.value)}
          disabled={busy}
          className="tnum h-9 rounded-[var(--radius)] border border-border bg-surface-2 px-2 text-xs"
        />
        <button
          type="button"
          onClick={fetchFacts}
          disabled={busy}
          className="h-9 rounded-[var(--radius)] border border-border px-3 text-xs font-semibold disabled:opacity-40"
        >
          Copy the week&rsquo;s facts
        </button>
      </div>

      <textarea
        value={payload}
        onChange={(event) => setPayload(event.target.value)}
        disabled={busy}
        rows={5}
        placeholder={'{"report_markdown": "…", "performance_assessment": [], "next_week_priorities": []}'}
        className="w-full rounded-[var(--radius)] border border-border bg-surface-2 px-3 py-2 font-mono text-[11px] leading-snug"
      />

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={publish}
          disabled={busy || !payload.trim()}
          className="min-h-[36px] rounded-[var(--radius)] px-4 text-xs font-bold disabled:opacity-40"
          style={{ background: "var(--accent)", color: "var(--accent-text)" }}
        >
          {busy ? "Working…" : "Verify and publish"}
        </button>
        <span className="text-[11px] leading-snug text-text-faint">
          Every figure is checked against the week before anything is published.
        </span>
      </div>

      {message ? (
        <p className="text-[12px] leading-snug" style={{ color: "var(--stood)" }}>
          {message}
        </p>
      ) : null}
      {error ? (
        <p className="text-[12px] leading-snug" style={{ color: "var(--missed)" }}>
          {error}
        </p>
      ) : null}

      {preview ? <WeekPreview analysis={preview} /> : null}
    </div>
  );
}
