import { safeRead } from "../supabase";
import { getRangeFacts } from "../weekFacts";
import {
  DEFAULT_THRESHOLDS,
  analyseWeek,
  type Thresholds,
  type WeekAnalysis,
} from "./weekAnalysis";
import { addDaysIso } from "./report";

/**
 * Three windows and the reference rows the comparison needs.
 *
 * The windows all come from getRangeFacts, the same function behind the
 * weekly brief, so a figure in the report and the same figure in the brief
 * cannot disagree. Nothing here re-derives a training number.
 */

interface ExerciseRow {
  id: number;
  name: string;
  muscle_group_id: number | null;
}

interface GroupRow {
  id: number;
  slug: string;
  name: string;
  sort_order: number;
}

export async function getWeekAnalysis(weekStart: string): Promise<{
  analysis: WeekAnalysis | null;
  error: string | null;
}> {
  const weekEnd = addDaysIso(weekStart, 6);
  const previousStart = addDaysIso(weekStart, -7);
  const baselineStart = addDaysIso(weekStart, -28);

  const [thisWeek, previousWeek, baseline, exercises, groups, settings, lastUsed] =
    await Promise.all([
      getRangeFacts(weekStart, weekEnd, baselineStart),
      getRangeFacts(previousStart, addDaysIso(weekStart, -1), previousStart),
      // The four weeks before this one, as one window. Divided by four it is
      // a weekly baseline; kept whole it is what a matched load is found in.
      getRangeFacts(baselineStart, addDaysIso(weekStart, -1), baselineStart),
      safeRead<ExerciseRow[]>((c) => c.from("exercises").select("id, name, muscle_group_id")),
      safeRead<GroupRow[]>((c) =>
        c.from("muscle_groups").select("id, slug, name, sort_order").order("sort_order"),
      ),
      safeRead<{ key: string; value: unknown }[]>((c) =>
        c.from("settings").select("key, value").eq("key", "coach_thresholds"),
      ),
      /**
       * Every logged exposure, newest first. Ordered this way the first row
       * for an exercise is its most recent, so one pass gives the last date
       * each muscle group was trained — including groups absent for longer
       * than any window this report compares over, which is the whole point
       * of asking.
       *
       * Logged only, like every other weekly figure. A reconstruction says
       * training happened; it does not date it the way a logged row does.
       *
       * The ceiling is generous rather than exact: if it is ever reached,
       * groups trained only before the cut would read as never trained, and
       * the report would say so rather than quietly assume a gap.
       */
      safeRead<{ exercise_id: number; sessions: unknown }[]>((c) =>
        c
          .from("hypertrophy_sets")
          .select("exercise_id, sessions(session_date)")
          .eq("provenance", "logged")
          .eq("is_drop", false)
          .order("created_at", { ascending: false })
          .limit(5000),
      ),
    ]);

  const error = thisWeek.error ?? previousWeek.error ?? baseline.error ?? exercises.error;
  if (error) return { analysis: null, error };

  const groupRows = groups.data ?? [];
  const groupById = new Map(groupRows.map((g) => [g.id, { slug: g.slug, name: g.name }]));

  // Keyed on the exercise's name, because that is what a week's rows carry.
  // The workout editor refuses a second entry with the same name in a list,
  // so a name identifies one exercise.
  const groupOfExercise = new Map<string, { slug: string; name: string }>();
  for (const e of exercises.data ?? []) {
    const group = e.muscle_group_id === null ? null : groupById.get(e.muscle_group_id);
    if (group) groupOfExercise.set(e.name, group);
  }

  const nameOfExercise = new Map((exercises.data ?? []).map((e) => [e.id, e.name]));
  const lastExposure = new Map<string, string>();
  for (const row of lastUsed.data ?? []) {
    const date = (row.sessions as { session_date: string } | null)?.session_date;
    if (!date) continue;
    const name = nameOfExercise.get(row.exercise_id);
    const group = name ? groupOfExercise.get(name) : undefined;
    if (!group) continue;
    const held = lastExposure.get(group.slug);
    if (!held || date > held) lastExposure.set(group.slug, date);
  }

  const stored = (settings.data ?? [])[0]?.value;
  const thresholds: Thresholds = {
    ...DEFAULT_THRESHOLDS,
    ...(stored && typeof stored === "object" ? (stored as Partial<Thresholds>) : {}),
  };

  return {
    analysis: analyseWeek(
      weekStart,
      weekEnd,
      thisWeek,
      previousWeek,
      baseline,
      {
        groupOfExercise,
        groups: groupRows.map((g) => ({ slug: g.slug, name: g.name })),
        lastExposure,
      },
      thresholds,
    ),
    error: null,
  };
}
