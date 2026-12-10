import {
  UNASSIGNED,
  buildHistoryDays,
  buildLanes,
  laneCeilings,
  regionOfExercise,
  type LaneInput,
} from "./historyLanes";
import type { Exercise, MuscleGroup, MuscleRegion } from "./types";

/**
 * The lanes, and the four ways a stack of them could lie: invent a day, read
 * an unrecorded load as a light one, pool a pull into the snatch, or put a
 * set under a muscle nobody trained.
 */

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) {
    console.log(`  ok   ${name}`);
  } else {
    failures += 1;
    console.error(`  FAIL ${name}`, detail ?? "");
  }
}

const exercises: Exercise[] = [
  { id: 1, slug: "squat", name: "Squat", muscle_group_id: 10, is_unilateral: false, sort_order: 1, is_active: true },
  { id: 2, slug: "press", name: "Press", muscle_group_id: 20, is_unilateral: false, sort_order: 2, is_active: true },
  // Catalogued, with no muscle group: must not be filed under a guess.
  { id: 3, slug: "carry", name: "Carry", muscle_group_id: null, is_unilateral: false, sort_order: 3, is_active: true },
  // A group that sits in no region.
  { id: 4, slug: "neck", name: "Neck", muscle_group_id: 30, is_unilateral: false, sort_order: 4, is_active: true },
];

const muscleGroups: MuscleGroup[] = [
  { id: 10, slug: "quads", name: "Quads", sort_order: 1, is_active: true },
  { id: 20, slug: "chest", name: "Chest", sort_order: 2, is_active: true },
  { id: 30, slug: "neck", name: "Neck", sort_order: 3, is_active: true },
];

const regions: MuscleRegion[] = [
  { slug: "legs", name: "Legs", groups: ["quads"] },
  { slug: "chest_biceps", name: "Chest & biceps", groups: ["chest", "biceps"] },
];

const base = (over: Partial<LaneInput> = {}): LaneInput => ({
  dates: ["2026-11-01", "2026-11-02", "2026-11-03", "2026-11-04"],
  sessions: [{ id: "s1", date: "2026-11-01" }],
  restDays: ["2026-11-02"],
  snatch: [],
  sets: [],
  metrics: [],
  exercises,
  muscleGroups,
  regions,
  ...over,
});

console.log("historyLanes");

// --- an exercise lands in one region, or in none ---------------------------
{
  const map = regionOfExercise(exercises, muscleGroups, regions);
  check("a grouped exercise finds its region", map.get(1) === "legs", map.get(1));
  check("and so does the other one", map.get(2) === "chest_biceps", map.get(2));
  check("no muscle group means no region", map.get(3) === UNASSIGNED, map.get(3));
  check("a group in no region means no region", map.get(4) === UNASSIGNED, map.get(4));
}

// --- three states, and they are not the same thing -------------------------
{
  const days = buildHistoryDays(base());
  const [trained, rest, , none] = days;

  check("a day with a session is trained", trained.state === "trained", trained.state);
  check("a recorded rest day is rest", rest.state === "rest", rest.state);
  check("a day with neither is none", none.state === "none", none.state);

  check("a rest day moved no iron, which is a zero", rest.snatch.value === 0, rest.snatch);
  check("and no iron in any region", rest.regions.legs.value === 0, rest.regions.legs);
  check("an unrecorded day holds no figure at all", none.snatch.value === null, none.snatch);
  check("not even a zero in a region", none.regions.legs.value === null, none.regions.legs);
  check(
    "a trained day that touched no region reads zero there",
    trained.regions.chest_biceps.value === 0,
    trained.regions.chest_biceps,
  );
}

// --- the snatch figure is weight by what came overhead ---------------------
{
  const days = buildHistoryDays(
    base({
      snatch: [
        { session_id: "s1", weight_kg: 45, received_total: 6, counts_as_full_lift: true },
        { session_id: "s1", weight_kg: "47.5", received_total: 2, counts_as_full_lift: true },
        // A pull never comes overhead and is not a snatch.
        { session_id: "s1", weight_kg: 60, received_total: null, counts_as_full_lift: false },
      ],
    }),
  );
  check("stood and caught both count", days[0].snatch.value === 45 * 6 + 47.5 * 2, days[0].snatch);
  check("a pull is not pooled into it", days[0].snatch.value === 365, days[0].snatch);
  check("and the figure is whole", days[0].snatch.partial === false);
}

// --- a block nobody counted is unknown, never zero -------------------------
{
  const uncounted = buildHistoryDays(
    base({
      snatch: [{ session_id: "s1", weight_kg: 45, received_total: null, counts_as_full_lift: true }],
    }),
  );
  check("a block with no count leaves the day unknown", uncounted[0].snatch.value === null, uncounted[0].snatch);

  const mixed = buildHistoryDays(
    base({
      snatch: [
        { session_id: "s1", weight_kg: 45, received_total: 4, counts_as_full_lift: true },
        { session_id: "s1", weight_kg: 50, received_total: null, counts_as_full_lift: true },
      ],
    }),
  );
  check("one counted block still gives a figure", mixed[0].snatch.value === 180, mixed[0].snatch);
  check("and it is marked as a floor, not a total", mixed[0].snatch.partial === true, mixed[0].snatch);
}

// --- a set without a load is not a set of nothing --------------------------
{
  const days = buildHistoryDays(
    base({
      sets: [
        { session_id: "s1", exercise_id: 1, load_kg: 100, reps: 8, sets_count: 3 },
        // The generated column would read this as 0 kg. It is not 0 kg.
        { session_id: "s1", exercise_id: 1, load_kg: null, reps: 8, sets_count: 2 },
      ],
    }),
  );
  check("the recorded set counts", days[0].regions.legs.value === 2400, days[0].regions.legs);
  check("the unrecorded one does not become zero", days[0].regions.legs.partial === true, days[0].regions.legs);

  const noneRecorded = buildHistoryDays(
    base({ sets: [{ session_id: "s1", exercise_id: 1, load_kg: null, reps: null, sets_count: 3 }] }),
  );
  check(
    "a region whose every set lacks a load is unknown, not zero",
    noneRecorded[0].regions.legs.value === null,
    noneRecorded[0].regions.legs,
  );
}

// --- sets land under the region their exercise belongs to ------------------
{
  const days = buildHistoryDays(
    base({
      sets: [
        { session_id: "s1", exercise_id: 1, load_kg: 100, reps: 10, sets_count: 1 },
        { session_id: "s1", exercise_id: 2, load_kg: 50, reps: 10, sets_count: 1 },
        { session_id: "s1", exercise_id: 3, load_kg: 20, reps: 10, sets_count: 1 },
      ],
    }),
  );
  check("legs gets the squat", days[0].regions.legs.value === 1000, days[0].regions.legs);
  check("chest gets the press", days[0].regions.chest_biceps.value === 500, days[0].regions.chest_biceps);
  check("the ungrouped one stands apart", days[0].regions[UNASSIGNED].value === 200, days[0].regions[UNASSIGNED]);
}

// --- a scale nobody reported is not a zero on it ---------------------------
{
  const days = buildHistoryDays(
    base({
      metrics: [
        { metric_date: "2026-11-01", metric: "fatigue", value_numeric: 6 },
        { metric_date: "2026-11-02", metric: "soreness", value_numeric: "4" },
        // A check-in on a day with no session is still a record of the day.
        { metric_date: "2026-11-04", metric: "fatigue", value_numeric: 3 },
      ],
    }),
  );
  const lanes = buildLanes(days, regions, {});
  const fatigue = lanes.find((l) => l.key === "fatigue")!;
  const soreness = lanes.find((l) => l.key === "soreness")!;
  const strength = lanes.find((l) => l.key === "perceived_strength")!;

  check("a reported scale is carried", fatigue.points[0].value === 6, fatigue.points[0]);
  check("a day without that reading is null", fatigue.points[1].value === null, fatigue.points[1]);
  check("a text value parses", soreness.points[1].value === 4, soreness.points[1]);
  check(
    "a reading survives on a day with no session",
    fatigue.points[3].value === 3 && fatigue.points[3].state === "none",
    fatigue.points[3],
  );
  check("a scale never reported is an empty lane", strength.empty === true, strength);
  check("and one that was is not", fatigue.empty === false, fatigue);
}

// --- months share one ceiling ----------------------------------------------
{
  const november = buildHistoryDays(
    base({ snatch: [{ session_id: "s1", weight_kg: 50, received_total: 10, counts_as_full_lift: true }] }),
  );
  const quiet = buildHistoryDays(
    base({ snatch: [{ session_id: "s1", weight_kg: 20, received_total: 1, counts_as_full_lift: true }] }),
  );
  const ceilings = laneCeilings([...november, ...quiet], regions);
  check("the ceiling is the tallest day anywhere", ceilings.snatch === 500, ceilings.snatch);

  const quietLanes = buildLanes(quiet, regions, ceilings);
  check(
    "so a quiet month is drawn short rather than full",
    quietLanes.find((l) => l.key === "snatch")!.max === 500,
    quietLanes.find((l) => l.key === "snatch")!.max,
  );
}

if (failures > 0) {
  console.error(`\n${failures} failing check(s)`);
  process.exit(1);
}
console.log("\nhistoryLanes: all checks passed");
