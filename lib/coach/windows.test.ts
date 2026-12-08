import { bodyweightTrend, countWindow, matchedWeekday, standRate } from "./windows";
import type { WeekFacts, WeekSet, WeekSnatchBlock } from "../weekFacts";

/**
 * The windows, and the three things they must not do: invent a day, pool a
 * pull into a stand rate, or turn a bodyweight reading into a deficit.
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

const set = (over: Partial<WeekSet> = {}): WeekSet => ({
  date: "2026-12-07",
  exercise_id: 1,
  exercise: "Pendulum squat",
  machine: "Maxim",
  gym: "White City",
  load_kg: 110,
  reps: 8,
  sets_count: 1,
  rir: 2,
  is_drop: false,
  volume_load_kg: 880,
  notes: null,
  ...over,
});

const block = (over: Partial<WeekSnatchBlock> = {}): WeekSnatchBlock => ({
  session_date: "2026-12-07",
  weight_kg: 45,
  variation: "full_snatch",
  counts_as_full_lift: true,
  attempts: 4,
  full_stand_successes: 3,
  received_not_stood: 1,
  is_substantiated: true,
  is_warmup: false,
  quality_10: 7,
  failure_mode: null,
  notes: null,
  ...over,
});

const facts = (over: Partial<WeekFacts> = {}): WeekFacts => ({
  weekStart: "2026-10-13",
  weekEnd: "2026-12-07",
  snatchBlocks: [],
  hypertrophySets: [],
  calisthenics: [],
  metrics: [],
  notes: [],
  experiments: [],
  daysWithRecords: 0,
  restDays: [],
  trainedDays: [],
  unclassifiedDays: [],
  importedRows: 0,
  error: null,
  ...over,
});

const groupOf = new Map([
  [1, "quads"],
  [2, "triceps"],
]);

console.log("windows");

// --- the window is the window ---------------------------------------------
{
  const f = facts({
    hypertrophySets: [
      set({ date: "2026-12-07", sets_count: 3 }), // today
      set({ date: "2026-12-01", sets_count: 2 }), // within 7
      set({ date: "2026-11-25", sets_count: 4 }), // within 28, outside 7
      set({ date: "2026-10-20", sets_count: 5 }), // within 56, outside 28
    ],
  });

  check("7 days reaches back six, not seven", countWindow(f, "2026-12-07", 7, groupOf).workingSets === 5, countWindow(f, "2026-12-07", 7, groupOf));
  check("28 days takes the one before that", countWindow(f, "2026-12-07", 28, groupOf).workingSets === 9);
  check("56 days takes them all", countWindow(f, "2026-12-07", 56, groupOf).workingSets === 14);
  check(
    "and the window says what it covered",
    countWindow(f, "2026-12-07", 7, groupOf).from === "2026-12-01",
  );
}

// --- a pull is not a snatch, a drop is not a set ---------------------------
{
  const f = facts({
    snatchBlocks: [
      block({ attempts: 10, full_stand_successes: 6 }),
      block({ variation: "panda_pull", counts_as_full_lift: false, attempts: 20, full_stand_successes: 20 }),
      block({ is_warmup: true, attempts: 6, full_stand_successes: 6 }),
    ],
    hypertrophySets: [set({ sets_count: 3 }), set({ sets_count: 9, is_drop: true })],
  });
  const w = countWindow(f, "2026-12-07", 7, groupOf);
  check("pulls and warm-ups stay out", w.snatchAttempts === 10 && w.snatchStood === 6, w);
  check("drops stay out", w.workingSets === 3, w);
}

// --- sets land under the group their exercise belongs to -------------------
{
  const f = facts({
    hypertrophySets: [
      set({ exercise_id: 1, sets_count: 4 }),
      set({ exercise_id: 2, sets_count: 2 }),
      // An exercise in no group is not quietly filed under one.
      set({ exercise_id: 99, sets_count: 7 }),
    ],
  });
  const w = countWindow(f, "2026-12-07", 7, groupOf);
  check("by group", w.setsByGroup.quads === 4 && w.setsByGroup.triceps === 2, w.setsByGroup);
  check("an ungrouped exercise joins no group", w.setsByGroup["99"] === undefined, w.setsByGroup);
  check("but it is still in the total", w.workingSets === 13, w);
}

// --- a rate needs a denominator -------------------------------------------
{
  check("three attempts state no rate", standRate(3, 2) === null);
  check("eight do", standRate(8, 4) === 50);
  check("and it is not rounded to a lie", standRate(11, 7) === 63.6);
}

// --- matched weekdays ------------------------------------------------------
{
  const f = facts({
    trainedDays: ["2026-12-07", "2026-11-23"],
    hypertrophySets: [
      set({ date: "2026-12-07", sets_count: 9 }),
      set({ date: "2026-11-23", sets_count: 4 }),
    ],
  });
  // 7 December 2026 is a Monday.
  const mondays = matchedWeekday(f, "2026-12-07", 1, 4);

  check("the series is the right weekday", mondays.every((c) => c.date.length === 10), mondays);
  check("newest first", mondays[0].date === "2026-12-07", mondays.map((c) => c.date));
  check("a week apart each time", mondays[1].date === "2026-11-30", mondays.map((c) => c.date));
  check("as many as asked for", mondays.length === 4);
  check("the ones with training carry it", mondays[0].workingSets === 9, mondays[0]);

  // The gap is the point: a Monday nobody trained must stay in the series.
  const empty = mondays.find((c) => c.date === "2026-11-30")!;
  check("a Monday with nothing is kept, not dropped", empty.workingSets === 0);
  check("and is marked as holding no record rather than as a zero", !empty.recorded, empty);
  check(
    "while a recorded day is marked recorded",
    mondays.find((c) => c.date === "2026-11-23")?.recorded === true,
  );
}

// --- bodyweight is a bodyweight --------------------------------------------
{
  const f = facts({
    metrics: [
      {
        metric: "bodyweight",
        label: "Bodyweight",
        unit: "kg",
        values: [76.4, 75.1],
        points: [
          { date: "2026-11-09", value: 76.4 },
          { date: "2026-12-07", value: 75.1 },
        ],
      },
    ],
  });
  const t = bodyweightTrend(f);
  check("the change is first to last", t.change === -1.3, t);
  check("over a span that is stated", t.spanDays === 28, t);
  check("and the readings survive", t.points.length === 2);

  const one = bodyweightTrend(facts({
    metrics: [
      { metric: "bodyweight", label: "Bodyweight", unit: "kg", values: [75], points: [{ date: "2026-12-07", value: 75 }] },
    ],
  }));
  check("one reading is not a trend", one.change === null && one.spanDays === null, one);

  check("and no reading is not zero", bodyweightTrend(facts()).change === null);
}

if (failures > 0) {
  console.error(`\n${failures} failing check(s)`);
  process.exit(1);
}
console.log("\nwindows: all checks passed");
