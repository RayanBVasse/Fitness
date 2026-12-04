"use client";

import { useState, useTransition } from "react";
import { Card, Empty, SectionTitle } from "@/components/ui";
import { WeeklyReport } from "@/components/coach/WeeklyReport";
import { WeekPreview } from "@/components/coach/WeekPreview";
import type { WeekAnalysis } from "@/lib/coach/weekAnalysis";
import type { CoachWeeklyReport } from "@/lib/coach/report";
import { longDate } from "@/lib/time";

/**
 * The weekly reviews: the current one, and the archive beside it.
 *
 * Reports are not generated here. They are written against the week's facts
 * and published through /api/coach/weekly-report, which recomputes those
 * facts and refuses anything whose figures trace to nothing. This screen
 * reads what survived that.
 *
 * Until the first report exists, the honest thing to show is that none does
 * — not an empty dashboard implying a week with nothing in it.
 */

export function CoachReports({
  reports,
  lastFinishedWeek,
}: {
  reports: CoachWeeklyReport[];
  /** The Monday of the most recent week that has finished. */
  lastFinishedWeek: string;
}) {
  const [week, setWeek] = useState<string | null>(reports[0]?.week_start ?? null);
  const showing = reports.find((r) => r.week_start === week) ?? reports[0] ?? null;

  if (!showing) {
    return (
      <Card>
        <SectionTitle>Weekly review</SectionTitle>
        <Empty>
          No week has been read yet. The first report covers the week of{" "}
          {longDate(lastFinishedWeek)}.
        </Empty>
        <Workbench lastFinishedWeek={lastFinishedWeek} />
      </Card>
    );
  }

  return (
    <>
      {reports.length > 1 ? (
        <Card>
          <SectionTitle aside={`${reports.length} weeks read`}>Weekly reviews</SectionTitle>
          <div className="flex flex-wrap gap-1.5">
            {reports.map((r) => {
              const on = r.week_start === showing.week_start;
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
        </Card>
      ) : null}

      <WeeklyReport report={showing} />

      <Card>
        <SectionTitle>Publish a reading</SectionTitle>
        <Workbench lastFinishedWeek={lastFinishedWeek} />
      </Card>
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
