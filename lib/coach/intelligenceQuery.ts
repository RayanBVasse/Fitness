import { safeRead } from "../supabase";
import { getRangeFacts } from "../weekFacts";
import { londonToday } from "../time";
import { addDaysIso, mondayOf } from "./report";
import { getWeekAnalysis } from "./weekAnalysisQuery";
import {
  WINDOWS,
  bodyweightTrend,
  countWindow,
  matchedWeekday,
  standRate,
  type BodyweightTrend,
  type WeekdayCell,
  type WindowCount,
} from "./windows";
import type { WeekAnalysis } from "./weekAnalysis";

/**
 * Everything the intelligence panel is allowed to reason from.
 *
 * Two halves that must not blur. `measured` is counted from the training
 * tables and nothing else. `evidence` is the library, and only the rows a
 * registrar has confirmed — a draft is readable in the library and is not
 * citable here, which is the whole reason the column exists.
 *
 * `missing` is the third thing, and the one that usually goes unsaid: what
 * the app does not record at all. Energy intake is the standing case. The
 * athlete is in a deficit and the app holds no measurement of it, so every
 * statement connecting performance to the deficit is an inference about
 * data that does not exist. Naming the absence here is what lets the layer
 * above refuse rather than estimate.
 */

export interface CitableSource {
  id: string;
  identifier: string;
  citation: string;
  title: string;
  year: number | null;
  topics: string[];
  key_findings: string;
  population: string | null;
  limitations: string | null;
  /** True where nobody has read the paper into the library yet. */
  findings_unsummarised: boolean;
}

export interface IntelligenceInput {
  as_of: string;
  measured: {
    windows: WindowCount[];
    /** The same weekday as `as_of`, back eight occurrences. */
    matchedWeekday: WeekdayCell[];
    week: WeekAnalysis | null;
    bodyweight: BodyweightTrend;
    /** Stand rate per load over 56 days, or null below the floor. */
    standRates: { load_kg: number; attempts: number; stood: number; rate: number | null }[];
  };
  evidence: CitableSource[];
  missing: string[];
}

interface EvidenceRow {
  id: string;
  identifier: string;
  citation: string;
  title: string;
  year: number | null;
  topics: string[];
  key_findings: string;
  population: string | null;
  limitations: string | null;
}

const UNSUMMARISED = "Not summarised";

export async function getIntelligenceInput(
  asOf = londonToday(),
): Promise<{ input: IntelligenceInput | null; error: string | null }> {
  const widest = Math.max(...WINDOWS);
  const from = addDaysIso(asOf, -(widest - 1));

  const [facts, week, evidence] = await Promise.all([
    // One read over the widest window; every narrower one is counted from it.
    getRangeFacts(from, asOf, from),
    // The week analysis already keeps the three-window comparison and the
    // neglect scan. Reused rather than recomputed.
    getWeekAnalysis(mondayOf(addDaysIso(asOf, -1))),
    safeRead<EvidenceRow[]>((c) =>
      c
        .from("coach_evidence")
        .select<string, EvidenceRow>(
          "id, identifier, citation, title, year, topics, key_findings, population, limitations",
        )
        // The gate. A draft is not evidence.
        .not("verified_at", "is", null)
        .order("year", { ascending: false }),
    ),
  ]);

  if (facts.error) return { input: null, error: facts.error };

  // Exercise to muscle group, keyed by id, as Progress keys it.
  const groupOf = new Map<number, string>();
  for (const g of week.analysis?.muscle_groups ?? []) {
    for (const s of facts.hypertrophySets) {
      if (!groupOf.has(s.exercise_id) && g.exercises.includes(s.exercise)) {
        groupOf.set(s.exercise_id, g.slug);
      }
    }
  }

  const perLoad = new Map<number, { attempts: number; stood: number }>();
  for (const b of facts.snatchBlocks) {
    if (!b.counts_as_full_lift || b.is_warmup) continue;
    const load = Number(b.weight_kg);
    if (!Number.isFinite(load) || load <= 0) continue;
    const acc = perLoad.get(load) ?? { attempts: 0, stood: 0 };
    acc.attempts += b.attempts ?? 0;
    acc.stood += b.full_stand_successes ?? 0;
    perLoad.set(load, acc);
  }

  const rows = evidence.data ?? [];
  const weekday = ((new Date(`${asOf}T00:00:00Z`).getUTCDay() + 6) % 7) + 1;

  return {
    input: {
      as_of: asOf,
      measured: {
        windows: WINDOWS.map((days) => countWindow(facts, asOf, days, groupOf)),
        matchedWeekday: matchedWeekday(facts, asOf, weekday, 8),
        week: week.analysis,
        bodyweight: bodyweightTrend(facts),
        standRates: [...perLoad.entries()]
          .sort((a, b) => a[0] - b[0])
          .map(([load_kg, v]) => ({
            load_kg,
            attempts: v.attempts,
            stood: v.stood,
            rate: standRate(v.attempts, v.stood),
          })),
      },
      evidence: rows.map((r) => ({
        ...r,
        topics: r.topics ?? [],
        findings_unsummarised: r.key_findings.startsWith(UNSUMMARISED),
      })),
      missing: missingThings(rows),
    },
    error: null,
  };
}

/**
 * What this app does not hold, said plainly so nothing has to be inferred
 * from its silence.
 */
function missingThings(evidence: EvidenceRow[]): string[] {
  const topics = new Set(evidence.flatMap((r) => r.topics ?? []));
  const missing = [
    // The standing one. Everything about the deficit rests on this.
    "Energy intake: not recorded anywhere in this app, in any form. Bodyweight " +
      "is recorded; a deficit is an inference from it and a cause is a further " +
      "inference again. No statement may attribute a performance change to the " +
      "deficit.",
    "Protein intake: not recorded.",
    "Rest between sets: not recorded.",
    "Whether a snatch caught and not stood was a deliberate catch or a failed " +
      "stand: the outcome enum records the result, not the intent, so the two " +
      "are one value and cannot be separated.",
    "Top-position stability in a skill: a completed attempt with no recorded " +
      "hold is not a zero-second hold.",
  ];

  if (!topics.has("calisthenics") && !topics.has("motor_skill")) {
    missing.push(
      "The library holds no verified source on calisthenics or skill " +
        "acquisition. Anything about those workstreams is unanchored.",
    );
  }
  if (!topics.has("olympic_lifting")) {
    missing.push("The library holds no verified source on Olympic lifting.");
  }

  const unread = evidence.filter((r) => r.key_findings.startsWith(UNSUMMARISED)).length;
  if (unread > 0) {
    missing.push(
      `${unread} of ${evidence.length} verified sources have no summarised ` +
        "findings. Their citations are confirmed; what they found is not in " +
        "the library, so they may be cited as existing and not as showing " +
        "anything in particular.",
    );
  }

  return missing;
}
