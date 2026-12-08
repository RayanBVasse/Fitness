"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Card, Empty, SectionTitle, wsColour } from "@/components/ui";
import type { CoachFinding } from "@/lib/queries";
import { londonTime } from "@/lib/time";

/**
 * What the records appear to be saying, and how sure that is.
 *
 * Compact until opened. The headline and the confidence are the whole of
 * what a glance needs; the figures, the reading and the citation are a tap
 * away, because a panel that shows everything at once is read as a wall and
 * then not read.
 *
 * Confidence is shown on every card and "insufficient" is drawn as an
 * answer rather than as a failure. A week whose records cannot settle a
 * question should produce several of them, and a panel that never says so
 * is a panel that is guessing.
 *
 * Findings are provisional. They are not priorities — those live in the
 * register, where follow-through is recorded — and nothing here changes
 * one.
 */

const CONFIDENCE: Record<CoachFinding["confidence"], { label: string; tone: string }> = {
  high: { label: "High confidence", tone: "var(--stood)" },
  moderate: { label: "Moderate", tone: "var(--text-dim)" },
  low: { label: "Low", tone: "var(--caught)" },
  insufficient: { label: "Insufficient evidence", tone: "var(--text-faint)" },
};

const ACTION: Record<CoachFinding["action"], string> = {
  maintain: "Maintain",
  monitor: "Monitor",
  modify: "Modify",
  investigate: "Investigate",
};

export function IntelligencePanel({ findings }: { findings: CoachFinding[] }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function analyse() {
    setError(null);
    setMessage(null);
    start(async () => {
      try {
        const response = await fetch("/api/coach/analyse", {
          method: "POST",
          cache: "no-store",
        });
        const body = await response.json();
        if (!response.ok || !body.ok) {
          throw new Error(body?.error ?? `Failed (${response.status})`);
        }
        setMessage(body.message);
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    });
  }

  const generated = findings[0]?.generated_at ?? null;

  return (
    <Card>
      <SectionTitle
        aside={
          generated ? `read ${londonTime(generated)}` : undefined
        }
      >
        What the records are saying
      </SectionTitle>

      {findings.length === 0 ? (
        <Empty>
          Nothing has been analysed yet. This reads your own records over 7, 28 and 56 days
          and may cite only sources whose citations have been resolved against a registrar.
        </Empty>
      ) : (
        <ol className="space-y-2">
          {findings.map((f) => {
            const confidence = CONFIDENCE[f.confidence];
            return (
              <li key={f.id}>
                <details className="rounded-[var(--radius)] border border-border">
                  <summary className="cursor-pointer px-3 py-2">
                    <span className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                      <span className="text-sm font-semibold">{f.headline}</span>
                      <span className="flex shrink-0 items-baseline gap-2">
                        {f.workstream ? (
                          <span
                            className="text-[10px] font-bold uppercase tracking-wide"
                            style={{ color: wsColour(f.workstream) }}
                          >
                            {f.workstream}
                          </span>
                        ) : null}
                        <span
                          className="text-[10px] font-bold uppercase tracking-wide"
                          style={{ color: confidence.tone }}
                        >
                          {confidence.label}
                        </span>
                      </span>
                    </span>
                  </summary>

                  <div className="space-y-2 border-t border-border px-3 py-2">
                    {/* The figures first. An interpretation read before the
                        numbers it rests on is just an opinion. */}
                    <div>
                      <Label>Evidence</Label>
                      <p className="tnum text-[12px] leading-snug text-text-dim">
                        {f.evidence?.text ?? "—"}
                      </p>
                    </div>

                    {f.interpretation ? (
                      <div>
                        <Label>Interpretation</Label>
                        <p className="text-[12px] leading-snug">{f.interpretation}</p>
                      </div>
                    ) : null}

                    <div>
                      <Label>Confidence</Label>
                      <p className="text-[12px] leading-snug" style={{ color: confidence.tone }}>
                        {confidence.label}
                        {f.confidence_note ? (
                          <span className="text-text-dim"> — {f.confidence_note}</span>
                        ) : null}
                      </p>
                    </div>

                    <div>
                      <Label>Scientific anchor</Label>
                      {f.sources.length === 0 ? (
                        <p className="text-[12px] leading-snug text-text-faint">
                          No verified source in this library was cited for this one.
                        </p>
                      ) : (
                        <ul className="space-y-1">
                          {f.sources.map((s) => (
                            <li key={s.id} className="text-[11px] leading-snug">
                              <a
                                href={`https://doi.org/${s.identifier}`}
                                target="_blank"
                                rel="noreferrer"
                                className="underline underline-offset-2"
                              >
                                {s.citation}
                              </a>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <div>
                      <Label>Suggested action</Label>
                      <p className="text-[12px] font-semibold">{ACTION[f.action]}</p>
                    </div>
                  </div>
                </details>
              </li>
            );
          })}
        </ol>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border pt-3">
        <button
          type="button"
          onClick={analyse}
          disabled={busy}
          className="min-h-[36px] rounded-[var(--radius)] px-4 text-xs font-bold disabled:opacity-40"
          style={{ background: "var(--accent)", color: "var(--accent-text)" }}
        >
          {busy ? "Reading…" : "Analyse latest data"}
        </button>
        <span className="text-[11px] leading-snug text-text-faint">
          Provisional, and separate from the week&rsquo;s approved priorities. A finding whose
          figures do not trace to your records, or whose citation was not offered to it, is
          dropped before it is stored.
        </span>
      </div>

      {message ? (
        <p className="mt-2 text-[12px]" style={{ color: "var(--stood)" }}>
          {message}
        </p>
      ) : null}
      {error ? (
        <p className="mt-2 text-[12px] leading-snug" style={{ color: "var(--missed)" }}>
          {error}
        </p>
      ) : null}
    </Card>
  );
}

function Label({ children }: { children: React.ReactNode }) {
  return (
    <span className="block text-[10px] font-bold uppercase tracking-[0.08em] text-text-faint">
      {children}
    </span>
  );
}
