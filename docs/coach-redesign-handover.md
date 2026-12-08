# Coach & Progress redesign — handover

Against *Progress & Coach Redesign v2.0* and the Coach ticket before it.
Fourteen commits, `2ba17d3..58cc8ad`. 36 files, +4,597 / −84.

---

## 1 · What changed

### New

| File | What it is |
| --- | --- |
| `supabase/migrations/0029_coach_weekly_reports.sql` | Weekly report storage |
| `supabase/migrations/0030_coach_report_verdict.sql` | The week's standout and warning |
| `supabase/migrations/0031_coaching_register.sql` | The register's third kind |
| `supabase/migrations/0032_observations_are_not_verdicts.sql` | Its constraint |
| `app/api/coach/week-facts/route.ts` | The week as this app computes it |
| `app/api/coach/weekly-report/route.ts` | Publish, with verification |
| `lib/coach/report.ts` | The report's vocabulary and submission schema |
| `lib/coach/weekAnalysis.ts` | The week against the weeks before it |
| `lib/coach/weekAnalysisQuery.ts` | Its three windows and reference rows |
| `components/coach/CoachReports.tsx` | Four tabs, admin collapsed |
| `components/coach/WeeklyReport.tsx` | One week's reading |
| `components/coach/WeekPreview.tsx` | What the engine sees, before anything is written |
| `components/progress/SnatchOutcomes.tsx` | How each attempt ended |
| `components/progress/MuscleGroupTrack.tsx` | Each muscle group on its own |
| `docs/weekly-report-task.md` | The scheduled task's contract |
| `docs/weekly-report-prompt.md` | Its prompt |
| `lib/auth.test.ts`, `lib/coach/report.test.ts`, `lib/coach/weekAnalysis.test.ts` | 141 checks across nine suites |

### Changed

`lib/weekFacts.ts` — reads the `days` table; carries `restDays`,
`trainedDays`, `unclassifiedDays`, `exercise_id` on each set, `points`
(dated) on each metric, and `failure_mode` on each block.
`lib/queries.ts` — `getCatalogues`, the report read path, `snatchOutcomes`,
control and quality on skills, and two counting fixes (§3 below).
`lib/weekBrief.ts` — coverage states the three kinds of day.
`lib/auth.ts`, `middleware.ts` — the machine token, good for two routes.
`app/coach/page.tsx` — tabs, live goal progress, the register and the months.
`app/progress/page.tsx` — the register and the monthly reviews removed.
`components/progress/{ProgressSections,DailyPlots,SevenDayProgress.module.css}` —
per-group charts, outcome bars, day-status markers.
`app/api/write/route.ts` — observations in the register.
`lib/types.ts` — the third kind, evidence strength, review date.

### Moved, not rewritten

`ExperimentRegister` and the monthly `CoachReviewPanel` render on Coach
instead of Progress. No rows touched, no component rewritten. The **weekly**
paste panels stayed on Progress: §9 lists the register, the monthly review
and the submission controls, and not those.

---

## 2 · Migrations

Four, all additive. No table dropped, no column removed, no row rewritten.
Each ends in probes that assert the rule and clean up after themselves.

| | What it does | Note |
| --- | --- | --- |
| `0029` | `coach_weekly_reports`, `report_status` enum, one-published-per-week partial index | Constraints: a week starts on a Monday and ends six days later; a published report must have passed verification |
| `0030` | `verdict jsonb` | Nullable — a week may have neither |
| `0031` | `experiment_kind` gains `observation`; `evidence_strength` enum; `last_reviewed_on` | Run before `0032` |
| `0032` | The constraint keeping a verdict off an observation | Separate because an enum label cannot be used in the transaction that adds it |

**Two were wrong on the first run, and the probes caught both.**

`0029` first wrote `status <> 'published' or verifier_status = 'passed'`.
With no verifier status that is `false OR NULL`, which is `NULL`, and a CHECK
evaluating to NULL *passes* — unverified reports would have published freely
and the table's central rule would have been decoration. Fixed with
`is not distinct from`, which is NULL-safe.

`0031` carried its constraint inline. `alter type … add value` commits the
label but nothing may mention it until that commit lands, and a CHECK naming
`'observation'` is as much a use as an insert. Postgres refused the file
with 55P04 and nothing applied. Split into `0031` and `0032`.

All four are applied.

---

## 3 · Analytical validation

### Found and fixed: two pages counting sets two ways

A hypertrophy row carries `sets_count` — how many sets it stands for. The
headline figure on the Progress card summed it; the setup detail summed it;
the Coach's analysis summed it. The **"Sets per week" chart counted one per
row**, and so did the per-group charts. A row recording three sets drew as
one set in the chart and three in the number directly above it. The History
session digests counted rows too, and counted drops among them, which the
week charts have always excluded.

Both now sum `sets_count` and exclude drops. Logged data is one row per set,
so the bars should not visibly move — the rule is now the same everywhere.

### Found and fixed: agreeing for two different reasons

Progress files a set under its muscle group by **exercise id**. The Coach's
analysis filed it by **name**, which agreed only while no two exercises
shared one — a guarantee the workout editor's rename button quietly removed.
Week facts now carry `exercise_id` and both sides key on it.

### Found and fixed: a rest day was not a fact

`getRangeFacts` never read the `days` table, so a recorded rest day and a day
nobody touched were the same absence. **This is §20's discrepancy.** The audit
called 5–6 December unclassified because the facts it was given could not say
otherwise; Progress reads `days` directly and called them rest. Both were
right about what they asked. Not a stale extraction, and it would have
recurred in every report.

### Standing rules, pinned by tests

A rate needs eight attempts. Pulls, drills and warm-ups never reach a stand
rate. A load is matched only on exercise × machine × gym, and a null machine
is an unknown one rather than the same one. A drop is not a working set.
Skill variations are never pooled, and counted attempts are never compared
with a carried-over block summary. Reconstruction is excluded from every
weekly figure and the exclusion is counted. A null count is not a zero.

141 checks across nine suites; types, lint and production build clean.

---

## 4 · Screenshots

**Not included, and not faked.** This machine has no
`SUPABASE_SERVICE_ROLE_KEY`, so every page here renders the setup notice.
Each component was verified in the browser against synthetic data during the
work, but a screenshot of a harness is not a screenshot of the product and
labelling one as the other would be worse than leaving the row empty.

Worth capturing from the deployed app: Coach's four tabs; a published week
showing the focus, both verdict cards and the collapsed narrative sections;
Progress's snatch outcome bars; the per-muscle-group charts; the recovery
plot with its day markers.

---

## 5 · Existing functionality

Ask Coach is unchanged — same component, same endpoint, same verifier, now
in its own tab. The register is the same component with the same rows and a
third kind added. Monthly reviews are the same panel reading the same
`context_notes`. Progress keeps its date filters, calendar, daily evidence,
coverage, workstream views, recovery trajectories, milestones and weekly
paste panels. The logger, the check-in and the workout editor were not
touched. Nine test suites pass, including the six that predate this work.

---

## 6 · Known limitations

**Nothing has run against the database.** No report has been published, no
priority has reached the register, no scheduled run has happened. Slug
generation, the regions write, the preset upsert, the verdict column and the
register writes have been proven by type-checking and by the screen's own
refusals, not by a row. The first real publish is the first real test.

**A deliberate catch cannot be distinguished from a failed stand.** The
outcome enum records the result, not the intent, so §5's five classes are
four plus unknown and blue is merged into amber. One nullable boolean on
`snatch_attempts` and one more tap in the logger would resolve it, backfilling
nothing. Undecided.

**Top-position stability is not recorded.** "Ascended but could not hold it"
is expressible only as `succeeded = true, hold_seconds = null`, which must
not be read as a zero-second hold. Second logging gap.

**The 24–72 hour load overlay is not built.** Quantifying "demand" means
choosing between tonnage, attempts and sets per workstream, and that choice
decides what the plot appears to claim about the knee. It wants a decision,
not a default.

**Monthly reports are pasted, not generated.** `coach_monthly_reports` does
not exist; the monthly review is still a `context_notes` row with the
month's brief beside it. §15's strategic monthly report is unbuilt.

**Two review stores coexist.** Generated weekly reports live in
`coach_weekly_reports`; pasted ones live in `context_notes` as
`weekly_review:<week>`. Deliberate — you chose to leave the paste workflow
alone — but a week could hold both and nothing reconciles them.

**Exercises in no muscle group** are counted in Progress's `unassigned`
bucket and silently dropped from the Coach's per-group analysis, while still
counting toward its coverage totals. Noticed, not yet fixed.

**`COACH_API_TOKEN` is set but unexercised.** The gate was verified locally
against a test token: no token 401, wrong token 401, right token through,
and refused on `/api/coach` and `/api/write`. The deployed value has never
been used by anything.
