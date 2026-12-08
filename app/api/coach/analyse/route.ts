import Anthropic from "@anthropic-ai/sdk";
import { NextResponse } from "next/server";
import { z } from "zod";
import { adminClient } from "@/lib/supabase";
import { redactDeep, verifyAnswer } from "@/lib/coach/verify";
import { getIntelligenceInput } from "@/lib/coach/intelligenceQuery";
import { londonToday } from "@/lib/time";

/**
 * Analyse the latest data.
 *
 * The model computes nothing and cites nothing of its own. It is handed a
 * bundle counted from the training tables, a list of sources a registrar has
 * confirmed, and a list of what this app does not record at all — and it may
 * use those three and no fourth thing.
 *
 * Two checks before anything is stored. Every number in a finding is run
 * against the bundle by the same verifier the Coach's answers go through;
 * every citation is checked against the ids that were sent. A finding that
 * fails either is dropped and counted, not corrected: a figure that traces
 * to nothing means the sentence containing it should not exist, and a
 * citation pointing at a source that was never offered is the exact failure
 * the library was built to prevent.
 *
 * Findings are provisional. They supersede the previous run and they touch
 * no priority: an approved recommendation lives in the register and is
 * changed by a person.
 */

export const dynamic = "force-dynamic";

const MODEL = "claude-opus-5-5";

const SYSTEM = `You are the analytical layer of a training observatory for one athlete training three workstreams: Olympic snatch, calisthenics and hypertrophy, while in a calorie deficit.

WHAT YOU ARE GIVEN
- measured: figures counted from this athlete's own records. Every window states what it covers and how many days held a record.
- evidence: scientific sources whose citations have been resolved against a registrar. Each carries an id.
- missing: what this app does not record. Read this before writing anything.

WHAT YOU MAY SAY
Every number you state must appear in "measured". You may not compute a new one, estimate one, or carry one over from general knowledge. If a figure is not there, the sentence needing it does not get written.

Every citation must be an id from "evidence". You may not cite a paper you know of that is not in that list, however well you know it. Where a source's key_findings says the findings are not summarised, you may cite it as existing and must not say what it found.

Where no source in the list covers a point, say so. "No verified source in this library addresses X" is a finding. Reaching for an adjacent paper is not.

THREE KINDS OF STATEMENT, NEVER BLENDED
- Observation: what the records show.
- Hypothesis: a possible explanation, named as untested, with what would settle it.
- Recommendation: what to do about it, only where the records support it.

THE DEFICIT
This athlete is in a calorie deficit and this app records no intake of any kind. Bodyweight is recorded. A bodyweight change is a measurement; a deficit is an inference from it; a deficit causing a performance change is a further inference again. Never attribute any performance change to the deficit. Where it is a plausible competing explanation, say that it cannot be tested because intake is not recorded.

WHAT YOU MUST NOT DO
- State a number that is not in "measured", or a citation id not in "evidence".
- Infer muscle loss from reduced training frequency. Less training recorded is less training recorded.
- Treat a rate below its floor as a rate. The bundle sets rates to null below eight attempts; a null is not a zero.
- Compare loads across gyms or machines. The bundle only matches within exercise, machine and gym.
- Pool skill variations, or compare counted attempts with a block summary.
- Read intent into a snatch caught and not stood. The record cannot distinguish a deliberate catch from a failed stand.
- Diagnose. The knee is undiagnosed and stays that way.
- Treat an unrecorded day as a rest day, or an absent figure as a zero.

CONFIDENCE
high: several comparable observations agreeing, above the floors.
moderate: a real signal with a short series or one window.
low: a pattern worth watching that one more session could overturn.
insufficient: the records cannot settle it. This is an answer, not a weak yes, and a sparse week should produce several.

Return 3 to 5 findings, most important first. Be concise and lead with the finding.

THE SHAPE
Return this and nothing else. These field names are the contract; a finding using any other name for a field is discarded unread.

{
  "findings": [
    {
      "rank": 1,
      "workstream": "snatch" | "hypertrophy" | "calisthenics" | null,
      "headline": "the finding in one line",
      "evidence_text": "the figures it rests on, with the window and the n",
      "interpretation": "your reading, or null",
      "confidence": "high" | "moderate" | "low" | "insufficient",
      "confidence_note": "why that level, or null",
      "action": "maintain" | "monitor" | "modify" | "investigate",
      "source_ids": ["an id from evidence, or none at all"]
    }
  ]
}`;

const Finding = z.object({
  rank: z.number().int().min(1).max(5),
  workstream: z.enum(["snatch", "hypertrophy", "calisthenics"]).nullish(),
  headline: z.string().trim().min(1).max(200),
  /** The measurements, the window and the n, in the athlete's own figures. */
  evidence_text: z.string().trim().min(1).max(1200),
  interpretation: z.string().trim().max(1500).nullish(),
  confidence: z.enum(["high", "moderate", "low", "insufficient"]),
  confidence_note: z.string().trim().max(600).nullish(),
  action: z.enum(["maintain", "monitor", "modify", "investigate"]),
  /** Ids from the evidence list. Anything else is refused. */
  source_ids: z.array(z.string().uuid()).max(4).default([]),
});

const Reply = z.object({ findings: z.array(Finding).min(1).max(5) });

/**
 * Which fields were wrong, as a short list.
 *
 * A zod error stringifies to every issue in full, which on four findings is
 * a paragraph of JSON on screen and tells a reader nothing they can act on.
 * The field names are the whole of what is useful.
 */
function fieldsAtFault(error: z.ZodError): string {
  const names = new Set(
    error.issues.map((issue) => issue.path.filter((p) => typeof p === "string").join(".")),
  );
  const listed = [...names].filter(Boolean).sort();
  return listed.length > 0 ? listed.join(", ") : "the overall shape";
}

export async function POST() {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { ok: false, error: "Analysis is not configured: ANTHROPIC_API_KEY is not set." },
      { status: 503 },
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

  const asOf = londonToday();
  const [{ input, error }, people] = await Promise.all([
    getIntelligenceInput(asOf),
    db.from("third_parties").select("alias, role").eq("is_active", true),
  ]);
  if (error || !input) {
    return NextResponse.json({ ok: false, error: error ?? "No data" }, { status: 500 });
  }

  const redactionList = people.data && people.data.length > 0 ? people.data : undefined;
  const { value: bundle } = redactDeep(input, redactionList);

  /* ---- ask ------------------------------------------------------------- */
  const client = new Anthropic({ apiKey });

  /**
   * One turn, and one correction.
   *
   * A reply in the wrong shape is a misunderstanding rather than a refusal,
   * and naming the fields that were missing fixes it far more often than
   * failing does — the same single retry the Coach's verifier uses, for the
   * same reason.
   */
  async function ask(correction?: string) {
    const response = await client.messages.create({
      model: MODEL,
      max_tokens: 8000,
      thinking: { type: "adaptive" },
      output_config: { effort: "high" },
      system: `${SYSTEM}\n\nToday is ${asOf} (Europe/London).`,
      messages: [
        {
          role: "user",
          content:
            `${JSON.stringify(bundle)}\n\n` +
            "Return JSON only, in the shape given above, with no prose around it." +
            (correction ? `\n\n${correction}` : ""),
        },
      ],
    });

    const text = response.content
      .filter((b): b is Anthropic.TextBlock => b.type === "text")
      .map((b) => b.text)
      .join("")
      .trim();
    const json = text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
    return Reply.safeParse(JSON.parse(json));
  }

  let parsed: z.infer<typeof Reply>;
  try {
    let attempt = await ask();
    if (!attempt.success) {
      attempt = await ask(
        "Your previous reply did not use the field names above: " +
          fieldsAtFault(attempt.error) +
          ". Send the same findings again using exactly those names.",
      );
    }
    if (!attempt.success) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "The analysis came back in a shape this app does not accept, twice. " +
            `The fields at fault were: ${fieldsAtFault(attempt.error)}. Nothing was stored.`,
        },
        { status: 502 },
      );
    }
    parsed = attempt.data;
  } catch (err) {
    if (err instanceof Anthropic.APIError) {
      return NextResponse.json(
        { ok: false, error: `Analysis unavailable (${err.status}): ${err.message}` },
        { status: 502 },
      );
    }
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Analysis failed" },
      { status: 500 },
    );
  }

  /* ---- check ----------------------------------------------------------- */
  const offered = new Set(input.evidence.map((e) => e.id));
  const kept: typeof parsed.findings = [];
  const dropped: { headline: string; why: string }[] = [];

  for (const finding of parsed.findings) {
    const invented = finding.source_ids.filter((id) => !offered.has(id));
    if (invented.length > 0) {
      dropped.push({ headline: finding.headline, why: `cited a source that was not offered` });
      continue;
    }
    const claimed = [
      finding.headline,
      finding.evidence_text,
      finding.interpretation ?? "",
      finding.confidence_note ?? "",
    ].join("\n");
    const check = verifyAnswer(claimed, [bundle], asOf);
    if (!check.ok) {
      dropped.push({
        headline: finding.headline,
        why: `figures that trace to nothing: ${check.unsourced.join(", ")}`,
      });
      continue;
    }
    kept.push(finding);
  }

  if (kept.length === 0) {
    return NextResponse.json(
      {
        ok: false,
        error: "Every finding failed its checks, so none was kept.",
        dropped,
      },
      { status: 422 },
    );
  }

  /* ---- store ----------------------------------------------------------- */
  const runId = crypto.randomUUID();

  const { error: supersedeError } = await db
    .from("coach_findings")
    .update({ superseded: true })
    .eq("superseded", false);
  if (supersedeError) {
    return NextResponse.json({ ok: false, error: supersedeError.message }, { status: 500 });
  }

  const { data: stored, error: insertError } = await db
    .from("coach_findings")
    .insert(
      kept
        .sort((a, b) => a.rank - b.rank)
        .map((f, index) => ({
          run_id: runId,
          // Renumbered: the model may have dropped a rank by failing a check,
          // and a list reading 1, 2, 4 invites a hunt for the missing one.
          rank: index + 1,
          workstream: f.workstream ?? null,
          headline: f.headline,
          evidence: {
            text: f.evidence_text,
            as_of: asOf,
            windows: input.measured.windows.map((w) => ({
              days: w.days,
              from: w.from,
              to: w.to,
              daysWithRecords: w.daysWithRecords,
            })),
          },
          interpretation: f.interpretation ?? null,
          confidence: f.confidence,
          confidence_note: f.confidence_note ?? null,
          action: f.action,
        })),
    )
    .select("id, rank");
  if (insertError) {
    return NextResponse.json({ ok: false, error: insertError.message }, { status: 500 });
  }

  const links = kept
    .sort((a, b) => a.rank - b.rank)
    .flatMap((f, index) =>
      f.source_ids.map((evidence_id) => ({
        finding_id: (stored ?? [])[index]?.id,
        evidence_id,
      })),
    )
    .filter((l) => l.finding_id);
  if (links.length > 0) {
    const { error } = await db.from("coach_finding_sources").insert(links);
    if (error) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    }
  }

  return NextResponse.json({
    ok: true,
    run_id: runId,
    kept: kept.length,
    dropped,
    message:
      dropped.length === 0
        ? `${kept.length} findings.`
        : `${kept.length} findings. ${dropped.length} dropped before storage.`,
  });
}
