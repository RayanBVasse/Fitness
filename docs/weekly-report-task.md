# The Sunday weekly report

What the scheduled task has to do, and what the app will refuse.

The report's prose is written outside this app. Its arithmetic is not trusted
for arriving well formed: `POST /api/coach/weekly-report` recomputes the week
from the training tables and checks every number in the submission against
what it found. A figure that traces to nothing is not an editorial
disagreement — it is a claim about training that did not happen — and the
report is stored as a draft instead of published.

## Credentials

Both routes take `x-coach-token: $COACH_API_TOKEN`. That token reaches these
two routes and nothing else: not the Coach's chat, not the write path, not any
page. Keep it out of anything the browser sees.

## 1. Read the week

```
GET https://<app>/api/coach/week-facts?week=YYYY-MM-DD
x-coach-token: …
```

`week` is any date in the week to read; it is snapped back to its Monday.
Omitted, it takes the week being closed: on Sunday that is the week ending
today, and on any other day the week that has just finished.

A week may be read on its last day, which is what the Sunday schedule does.
`week_complete` says whether it is over; when it is not, `reading_note` says
so, the app adds the same caveat to the report's `warnings`, and anything
trained later that evening is simply not in the figures.

The response carries:

| Field | What it is |
| --- | --- |
| `facts` | The week's rows, logged only. Reconstruction is excluded and counted. |
| `brief_markdown` | The same facts as prose, as the weekly brief writes them. |
| `analysis` | The week against the week before it and a four-week baseline. |
| `previous_report` | Last week's published reading and its priorities, or null. |
| `redacted_names` | Third parties replaced with roles before anything left the app. |

`analysis.coverage` is the first thing to read. A week whose sets mostly have
no machine recorded cannot be compared with any earlier week, however many
sets it holds, and a report that says little about such a week is correct
rather than lazy. Say so in `warnings` instead of reaching for something to
conclude.

## 2. Write the reading

```
POST https://<app>/api/coach/weekly-report
x-coach-token: …
content-type: application/json
```

```jsonc
{
  "week_start": "2026-11-23",            // the Monday, and it must be one
  "report_markdown": "…",                 // the prose
  "performance_assessment": [
    {
      "area": "triceps",                  // a workstream, or a muscle group slug
      "scope": "muscle_group",            // "workstream" | "muscle_group"
      "verdict": "declined",              // improved | maintained | declined | insufficient
      "statement": "No direct work for a second week.",
      "evidence": ["0 sets, against a baseline of 6 a week"]
    }
  ],
  "previous_plan_evaluation": [
    {
      "experiment_id": "…",               // from previous_report.priorities
      "statement": "Restore one triceps exposure.",
      // Was it done? And, separately, did it help? An exposure met is not a
      // performance improved, and a week can defer for recovery and improve.
      "adherence": "not_achieved",        // achieved | partly | deferred | not_achieved | unverified
      "adherence_note": "No triceps sets were recorded.",
      "performance": "insufficient",      // improved | maintained | declined | insufficient
      "performance_note": null,
      "evidence": []
    }
  ],
  "next_week_priorities": [               // at most three
    {
      "rank": 1,
      "workstream": "hypertrophy",
      "target": "Triceps",
      "observation": "Absent for two weeks, against 6 a week before that.",
      "recommendation": "Restore one modest exposure, if recovery permits.",
      "measurement": "Working sets, reps and matched-load performance.",
      // Optional, and only where the thing is countable. The app shows
      // progress towards it during the week. Reaching the number is not the
      // same as the training being good, and the screen says so.
      "goal": { "metric": "working_sets", "area": "triceps", "value": 3 },
      "limit": null,                      // a recovery or injury bound, where one is recorded
      "level": "high"                     // high | medium | low
    }
  ],
  "warnings": ["45 kg saw 3 attempts, below the floor for a rate."],
  "publish": true,
  "force": false                          // supersede a reading published minutes ago
}
```

### What the app does with it

- Every number in the prose, the assessments, the priorities and the warnings
  is checked against the week. Failures are listed in `unsourced_numbers` and
  the report is stored as a draft.
- Each priority becomes a `recommendation` in the register, live from the
  Monday after the week it was written about. The report keeps the ranking and
  the row ids.
- `goal.metric` is `working_sets`, `exposures` or `snatch_attempts`; `area` is
  a muscle group slug for the first two. A goal naming something the catalogue
  does not hold is shown as unmeasurable, never as zero.
- Each `previous_plan_evaluation` entry updates that recommendation's
  follow-through. Five readings map onto the four the register holds:
  `achieved → followed`, `partly → partly`, `deferred → declined`,
  `not_achieved` and `unverified → not_yet`. The fuller reading stays in the
  report.
- The previously published report for the week becomes `superseded`. It is not
  deleted: the recommendations in it were acted on.

### What it refuses

| Status | When |
| --- | --- |
| 422 | `week_start` is not a Monday, the week has not reached its last day, more than three priorities, a blank report |
| 409 | A different reading was published for this week in the last ten minutes. Send `force: true` if it is a genuine regeneration |
| 503 | The database is unreachable |

A retry that posts **identical** prose for a week already published writes
nothing and returns the existing row with `duplicate: true`. A job that timed
out after writing should treat that as success.

Every response carries `ok`. A verified report that could not be published is
not a failure of the run; a report whose figures trace to nothing is not a
success of it.

## Rules the reading has to keep

These are the app's, not suggestions. A report that breaks them is wrong even
when every number in it verifies.

- **Measured, reported and interpretation are three different things.** A
  journal entry is something the athlete said. A tool result is something the
  rows say. A reading is yours. Attribute each.
- **A rate needs a denominator and at least eight attempts.** Below that, the
  counts are given and no rate is stated.
- **Loads are comparable only on the same exercise, machine and gym.** A null
  machine is not the same machine; it is an unrecorded one.
- **A drop set is not a working set** at its load.
- **Pulls, drills and warm-ups are not snatches** and never reach a stand rate.
- **Skill variations are never pooled.** A wall handstand and a freestanding
  one are not one skill with a rate between them.
- **A chosen catch and a failed stand are the same row.** The record cannot
  tell them apart. Say so rather than guessing.
- **Reduced frequency is not muscle loss.** Separate a change in performance
  from a change in how much was recorded.
- **Maintaining one workstream while improving another is a good week.**
- **A deferred exercise is not a failure.** A flag in `analysis.neglect` is a
  question, and the reason — deferred, replaced, or simply missed — is in the
  notes, not the rows.
- **Never prescribe catch-up volume** because a week was missed, and never
  prescribe compulsory rest. Priorities are adaptable, not mandatory.
- **No diagnosis.** The knee is undiagnosed and stays that way.
- **An unlogged day is not a rest day.** A recorded rest day is a fact; a
  silent one is a gap.
