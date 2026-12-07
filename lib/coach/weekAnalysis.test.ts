import {
  DEFAULT_THRESHOLDS,
  MIN_ATTEMPTS_FOR_RATE,
  analyseWeek,
  detectNeglect,
  measureGoal,
} from "./weekAnalysis";
import type { WeekFacts, WeekSet, WeekSkill, WeekSnatchBlock } from "../weekFacts";

/**
 * What the comparison is allowed to say.
 *
 * The rules under test are the ones that would otherwise be quietly broken:
 * a load is comparable only on the same machine at the same gym, a rate needs
 * a denominator, variations are never pooled, and a group is measured against
 * its own history rather than a target invented here.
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
  date: "2026-11-24",
  exercise_id: EXERCISE_ID[String(over.exercise ?? "Pendulum squat")] ?? 1,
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
  session_date: "2026-11-24",
  weight_kg: 50,
  variation: "full_snatch",
  counts_as_full_lift: true,
  attempts: 4,
  full_stand_successes: 2,
  received_not_stood: 1,
  is_substantiated: true,
  is_warmup: false,
  quality_10: 6,
  failure_mode: null,
  notes: null,
  ...over,
});

const skill = (over: Partial<WeekSkill> = {}): WeekSkill => ({
  variation: "Freestanding handstand",
  attempts: 6,
  successes: 3,
  longestHold: 12,
  minHoldSeconds: 10,
  basis: "attempt",
  ...over,
});

const facts = (over: Partial<WeekFacts> = {}): WeekFacts => ({
  weekStart: "2026-11-23",
  weekEnd: "2026-11-29",
  snatchBlocks: [],
  hypertrophySets: [],
  calisthenics: [],
  metrics: [],
  notes: [],
  experiments: [],
  daysWithRecords: 5,
  restDays: [],
  trainedDays: [],
  unclassifiedDays: [],
  importedRows: 0,
  error: null,
  ...over,
});

const EXERCISE_ID: Record<string, number> = {
  "Pendulum squat": 1,
  "Leg extension": 2,
  "Cable pushdown": 3,
};

const reference = {
  groupOfExercise: new Map([
    [1, { slug: "quads", name: "Quadriceps" }],
    [2, { slug: "quads", name: "Quadriceps" }],
    [3, { slug: "triceps", name: "Triceps" }],
  ]),
  groups: [
    { slug: "quads", name: "Quadriceps" },
    { slug: "triceps", name: "Triceps" },
  ],
  lastExposure: new Map([
    ["quads", "2026-11-24"],
    ["triceps", "2026-11-05"],
  ]),
};

const run = (now: Partial<WeekFacts>, prev: Partial<WeekFacts>, base: Partial<WeekFacts>) =>
  analyseWeek(
    "2026-11-23",
    "2026-11-29",
    facts(now),
    facts({ weekStart: "2026-11-16", weekEnd: "2026-11-22", ...prev }),
    facts({ weekStart: "2026-10-26", weekEnd: "2026-11-22", ...base }),
    reference,
  );

console.log("weekAnalysis");

// --- a rate needs a denominator -------------------------------------------
{
  const a = run({ snatchBlocks: [block({ attempts: 4, full_stand_successes: 2 })] }, {}, {});
  const load = a.snatch.by_load[0];
  check("four attempts state no rate", load.stand_rate_pct === null, load);
  check("but the counts are still given", load.attempts === 4 && load.stood === 2, load);

  const b = run(
    { snatchBlocks: [block({ attempts: 12, full_stand_successes: 6, received_not_stood: 2 })] },
    {},
    {},
  );
  const enough = b.snatch.by_load[0];
  check(
    `at ${MIN_ATTEMPTS_FOR_RATE} attempts or more a rate is stated`,
    enough.stand_rate_pct === 50,
    enough,
  );
  check("and misses are what is left over", enough.missed === 4, enough);
}

// --- a pull is not a snatch ------------------------------------------------
{
  const a = run(
    {
      snatchBlocks: [
        block({ attempts: 10, full_stand_successes: 5 }),
        block({ variation: "panda_pull", counts_as_full_lift: false, attempts: 20, full_stand_successes: 20 }),
        block({ is_warmup: true, attempts: 6, full_stand_successes: 6 }),
      ],
    },
    {},
    {},
  );
  check("pulls and warm-ups stay out of the count", a.snatch.attempts === 10, a.snatch);
}

// --- what the record cannot say -------------------------------------------
{
  const a = run({ snatchBlocks: [block()] }, {}, {});
  check(
    "a chosen catch and a failed stand are not distinguishable, and it says so",
    a.snatch.deliberate_catch_distinguishable === false,
  );
}

// --- a load means the same thing only on the same machine ------------------
{
  const a = run(
    { hypertrophySets: [set({ load_kg: 115, reps: 8 })] },
    {},
    { hypertrophySets: [set({ date: "2026-11-17", load_kg: 110, reps: 8 })] },
  );
  const quads = a.muscle_groups.find((g) => g.slug === "quads")!;
  check("a matched setup is compared", quads.matched.length === 1, quads.matched);
  check("and the change is arithmetic, not a verdict", quads.matched[0]?.load_delta === 5, quads.matched[0]);

  const b = run(
    { hypertrophySets: [set({ load_kg: 115, gym: "Greenford" })] },
    {},
    { hypertrophySets: [set({ date: "2026-11-17", load_kg: 110, gym: "White City" })] },
  );
  const otherGym = b.muscle_groups.find((g) => g.slug === "quads")!;
  check("two gyms are not compared", otherGym.matched.length === 0, otherGym.matched);

  const c = run(
    { hypertrophySets: [set({ load_kg: 115, machine: null })] },
    {},
    { hypertrophySets: [set({ date: "2026-11-17", load_kg: 110, machine: "Maxim" })] },
  );
  const unknownMachine = c.muscle_groups.find((g) => g.slug === "quads")!;
  check(
    "an unrecorded machine is not the same machine",
    unknownMachine.matched.length === 0,
    unknownMachine.matched,
  );
}

// --- a drop is not a set ---------------------------------------------------
{
  const a = run(
    { hypertrophySets: [set(), set({ is_drop: true, load_kg: 80 })] },
    {},
    {},
  );
  const quads = a.muscle_groups.find((g) => g.slug === "quads")!;
  check("drops are left out of the set count", quads.working_sets === 1, quads);
}

// --- nothing recorded is a fact about the record ---------------------------
{
  const a = run({ hypertrophySets: [] }, {}, {});
  const triceps = a.muscle_groups.find((g) => g.slug === "triceps")!;
  check("a group with nothing this week is insufficient", triceps.determined === "insufficient");
  check("and the reason names the last exposure", Boolean(triceps.reason?.includes("2026-11-05")), triceps.reason);
}

// --- variations are never pooled -------------------------------------------
{
  const a = run(
    { calisthenics: [skill(), skill({ variation: "Wall handstand", attempts: 3, successes: 3 })] },
    { calisthenics: [skill({ attempts: 4, successes: 1, longestHold: 9 })] },
    {},
  );
  check("each variation is read on its own", a.calisthenics.length === 2, a.calisthenics);
  const free = a.calisthenics.find((s) => s.variation === "Freestanding handstand")!;
  check("one with a comparable week before it is compared", free.determined === null, free);
  const wall = a.calisthenics.find((s) => s.variation === "Wall handstand")!;
  check("one without is insufficient, and says why", wall.determined === "insufficient", wall.reason);

  const b = run(
    { calisthenics: [skill({ basis: "attempt" })] },
    { calisthenics: [skill({ basis: "summary" })] },
    {},
  );
  check(
    "counted attempts and a block summary are not compared",
    b.calisthenics[0].determined === "insufficient",
    b.calisthenics[0].reason,
  );
}

// --- neglect is measured against the athlete's own history -----------------
{
  // Four weeks at six sets a week, then none.
  const base = {
    hypertrophySets: [0, 7, 14, 21].flatMap((offset) =>
      [1, 2, 3, 4, 5, 6].map(() =>
        set({
          exercise: "Cable pushdown",
          date: new Date(Date.parse("2026-10-26") + offset * 86400000)
            .toISOString()
            .slice(0, 10),
        }),
      ),
    ),
  };
  const a = run({ hypertrophySets: [] }, {}, base);
  const flagged = a.neglect.find((n) => n.slug === "triceps");
  check("an established pattern dropped to nothing is flagged", Boolean(flagged), a.neglect);
  check("against its own baseline, not a target", flagged?.baseline_sets_per_week === 6, flagged);

  // One set a week is not an established pattern, so a quiet week is not a
  // finding about it.
  const thin = {
    hypertrophySets: [set({ exercise: "Cable pushdown", date: "2026-10-26" })],
  };
  const b = analyseWeek(
    "2026-11-23",
    "2026-11-29",
    facts({ hypertrophySets: [] }),
    facts({ weekStart: "2026-11-16", weekEnd: "2026-11-22" }),
    facts({ weekStart: "2026-10-26", weekEnd: "2026-11-22", ...thin }),
    { ...reference, lastExposure: new Map([["triceps", "2026-11-28"]]) },
  );
  check(
    "a group that was never much of the week is not called neglected",
    !b.neglect.some((n) => n.slug === "triceps"),
    b.neglect,
  );
}

// --- the thresholds are the athlete's, not the code's ----------------------
{
  const groups = [
    {
      slug: "triceps",
      name: "Triceps",
      exposures: 1,
      exercises: [],
      working_sets: 3,
      previous_week: { exposures: 2, working_sets: 6 },
      baseline: { weeks: 4, sets_per_week: 6, exposures_per_week: 2 },
      days_since_last_exposure: 2,
      matched: [],
      determined: null,
      reason: null,
    },
  ];
  check(
    "half the baseline is at the default line",
    detectNeglect(groups, DEFAULT_THRESHOLDS).length === 1,
  );
  check(
    "a stricter line lets it through",
    detectNeglect(groups, { ...DEFAULT_THRESHOLDS, neglect_shortfall: 0.25 }).length === 0,
  );
}

// --- a goal measured against the week being lived --------------------------
{
  const a = run(
    { hypertrophySets: [set({ exercise: "Cable pushdown", date: "2026-11-24", sets_count: 2 })] },
    {},
    {},
  );

  check(
    "sets are counted towards a set goal",
    measureGoal({ metric: "working_sets", area: "triceps", value: 3 }, a).done === 2,
  );
  check(
    "a day is one exposure however many sets it held",
    measureGoal({ metric: "exposures", area: "triceps", value: 1 }, a).done === 1,
  );
  check(
    "the slug and the name both find the group",
    measureGoal({ metric: "working_sets", area: "Triceps", value: 3 }, a).done === 2,
  );

  // A goal naming something this app does not have is not a goal of zero.
  const unknown = measureGoal({ metric: "working_sets", area: "forearms", value: 3 }, a);
  check("an area the catalogue lacks is not measurable", !unknown.measurable, unknown);
  check("and is not reported as nothing done", unknown.done === 0 && !unknown.measurable);

  const snatch = run({ snatchBlocks: [block({ attempts: 11 })] }, {}, {});
  check(
    "snatch attempts need no area",
    measureGoal({ metric: "snatch_attempts", value: 10 }, snatch).done === 11,
  );
}

// --- the two pages count the same thing the same way -----------------------
//
// Progress counted one per row here and summed sets_count everywhere else,
// including in the figure at the top of the same card. These pin the rule
// both derivations now keep: a row stands for sets_count sets.
{
  const a = run(
    {
      hypertrophySets: [
        set({ sets_count: 3 }),
        set({ sets_count: 1 }),
        set({ sets_count: 2, is_drop: true }),
      ],
    },
    {},
    {},
  );
  const quads = a.muscle_groups.find((g) => g.slug === "quads")!;
  check("a row stands for sets_count sets, not for one", quads.working_sets === 4, quads);
  check("and a drop stands for none of them", a.coverage.hypertrophy.working_sets === 4, a.coverage);

  // Two rows on one day is one exposure, however many sets they carried.
  check("exposures count days, not rows", quads.exposures === 1, quads);
}

// --- a set is filed by its catalogue row, not by its name ------------------
{
  const renamed = run(
    { hypertrophySets: [set({ exercise: "Pendulum squat (Maxim)", sets_count: 2 })] },
    {},
    {},
  );
  const quads = renamed.muscle_groups.find((g) => g.slug === "quads")!;
  check(
    "a renamed exercise stays under its muscle group",
    quads.working_sets === 2,
    quads,
  );
}

if (failures > 0) {
  console.error(`\n${failures} failing check(s)`);
  process.exit(1);
}
console.log("\nweekAnalysis: all checks passed");
