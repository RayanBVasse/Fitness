-- ============================================================================
-- Fitness Observatory — the weekly coaching report, kept
--
-- Until now a week's review was a document pasted into a note: one per week,
-- upserted on `weekly_review:<week>`, prose and nothing else. It could not be
-- asked what it recommended, and nothing could be asked whether the
-- recommendation was followed. The register (0023, 0027) answers the second
-- question. This table answers the first, and holds the reading itself.
--
-- It stores assessments, never observations. Nothing here is a set, a lift or
-- a hold; every figure in `data_snapshot` is a copy of something already
-- recorded elsewhere, kept so that a report can be read later beside the
-- numbers it was written from. The Coach does not write training records and
-- this table is not a second training database.
--
-- WHAT THE CONSTRAINTS ARE FOR
--
-- A week is Monday to Sunday, always. `week_start` must be a Monday and
-- `week_end` must be six days after it, so a report cannot quietly describe a
-- window of its own choosing and be filed beside ones that do not.
--
-- One published report per week, enforced by a partial unique index rather
-- than by the writer remembering. Earlier versions stay as `superseded`: a
-- report regenerated after late data entry must not erase the one the week
-- was actually read with, because the recommendations in it were acted on.
--
-- A published report must have passed verification. The report's prose may be
-- written outside this app; its arithmetic is checked inside it, against facts
-- this app recomputed, and a report whose figures trace to nothing is stored
-- as a draft and never shown as the week's reading. "Failures must not produce
-- empty or fabricated reports" is a database rule here, not a convention.
--
-- `analysis_version` records which engine produced the assessment, so a change
-- in how a figure is derived is visible in the archive rather than silently
-- rewriting what older reports appear to have claimed.
--
-- A NOTE ON THE CONSTRAINT THAT MATTERS
--
-- It was first written as `status <> 'published' or verifier_status = 'passed'`
-- and did not hold. A report with no verifier_status at all gives false OR
-- NULL, which is NULL, and a CHECK that evaluates to NULL passes: unverified
-- reports would have published freely, and the rule this table exists to
-- enforce would have been decoration. Probe 2 below caught it on the first
-- run. `is not distinct from` is NULL-safe, returning false where `=` returns
-- unknown, so the absence of a verdict now reads as what it is rather than as
-- permission.
-- ============================================================================

do $$ begin
  create type fitness.report_status as enum ('draft', 'published', 'superseded');
exception when duplicate_object then null; end $$;

create table if not exists fitness.coach_weekly_reports (
  id                       uuid primary key default gen_random_uuid(),

  -- Monday, and the Sunday six days later. Stable boundaries, so a week is
  -- comparable with the week before it without a window to agree on first.
  week_start               date not null,
  week_end                 date not null,

  generated_at             timestamptz not null default now(),
  -- 1, 2, 3 … within one week. A regeneration supersedes, never overwrites.
  report_version           integer not null default 1,
  status                   fitness.report_status not null default 'draft',

  -- The facts the reading was made from, as this app computed them, with the
  -- provenance of each. Kept so an old report can be read beside the numbers
  -- it was written from rather than beside today's recomputation of them.
  data_snapshot            jsonb not null,

  -- Per workstream and per muscle group: improved / maintained / declined /
  -- insufficient, with what each verdict rests on.
  performance_assessment   jsonb,

  -- Last week's priorities, and what happened to each.
  previous_plan_evaluation jsonb,

  -- Up to three, as a ranking that points at fitness.experiments rows. The
  -- recommendations themselves live in the register, where follow-through is
  -- already recorded; two homes for one recommendation would drift.
  next_week_priorities     jsonb,

  report_markdown          text not null,

  -- What the report could not establish: unanswered check-ins, loads below the
  -- rate floor, a muscle group with no comparable observation. Stated rather
  -- than left as silence, because silence reads as nothing being wrong.
  warnings                 jsonb not null default '[]'::jsonb,

  analysis_version         text not null,

  -- Mirrors coach_messages: the same verifier, over the same kind of claim.
  verifier_status          text check (verifier_status in ('passed', 'rejected')),
  unsourced_numbers        text[] not null default '{}',

  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now(),

  constraint coach_weekly_reports_week_is_monday
    check (extract(isodow from week_start) = 1),
  constraint coach_weekly_reports_week_is_seven_days
    check (week_end = week_start + 6),
  constraint coach_weekly_reports_version_is_positive
    check (report_version >= 1),
  constraint coach_weekly_reports_markdown_not_blank
    check (length(btrim(report_markdown)) > 0),
  -- The rule that matters. A report nobody could check does not become the
  -- week's reading by being the only one there.
  constraint coach_weekly_reports_published_was_verified
    check (status <> 'published' or verifier_status is not distinct from 'passed'),
  unique (week_start, report_version)
);

-- The first run of this migration created the table with the broken form of
-- that constraint before failing at its own probe. `create table if not
-- exists` would leave such a table standing with the hole in it, so the
-- constraint is replaced rather than assumed — on a table created a moment
-- ago by the statement above, this is a no-op.
delete from fitness.coach_weekly_reports where analysis_version = 'probe';

alter table fitness.coach_weekly_reports
  drop constraint if exists coach_weekly_reports_published_was_verified;

alter table fitness.coach_weekly_reports
  add constraint coach_weekly_reports_published_was_verified
  check (status <> 'published' or verifier_status is not distinct from 'passed');

-- One current reading per week; every earlier one stays readable.
create unique index if not exists coach_weekly_reports_one_published
  on fitness.coach_weekly_reports (week_start)
  where status = 'published';

create index if not exists coach_weekly_reports_week_idx
  on fitness.coach_weekly_reports (week_start desc, report_version desc);

drop trigger if exists touch_coach_weekly_reports on fitness.coach_weekly_reports;
create trigger touch_coach_weekly_reports
  before update on fitness.coach_weekly_reports
  for each row execute function fitness.touch_updated_at();

-- 0005 revoked anon and authenticated on this schema; 0006 granted the server
-- role everything and set default privileges. Stated anyway, because this
-- table is written by a route that has to work on the first Sunday.
grant all privileges on fitness.coach_weekly_reports to service_role;

-- ---------------------------------------------------------------------------
-- Verify.
--
-- 1. A week that is not Monday to Sunday is refused. Expect the notice.
-- ---------------------------------------------------------------------------
do $$
begin
  insert into fitness.coach_weekly_reports
    (week_start, week_end, data_snapshot, report_markdown, analysis_version)
  values (date '2026-12-01', date '2026-12-07', '{}'::jsonb, 'probe', 'probe');
  raise exception 'CHECK FAILED: a Tuesday was accepted as a week start';
exception
  when check_violation then raise notice 'ok: a week starts on a Monday';
end $$;

-- ---------------------------------------------------------------------------
-- 2. A published report with no passed verification is refused.
-- ---------------------------------------------------------------------------
do $$
begin
  insert into fitness.coach_weekly_reports
    (week_start, week_end, status, data_snapshot, report_markdown, analysis_version)
  values (date '2026-11-30', date '2026-12-06', 'published',
          '{}'::jsonb, 'probe', 'probe');
  raise exception 'CHECK FAILED: an unverified report was published';
exception
  when check_violation then raise notice 'ok: publishing requires verification';
end $$;

-- ---------------------------------------------------------------------------
-- 3. Two published reports for one week are refused; a superseded one beside
--    a published one is not. Expect the notice, then one row of each status.
-- ---------------------------------------------------------------------------
do $$
begin
  insert into fitness.coach_weekly_reports
    (week_start, week_end, report_version, status, verifier_status,
     data_snapshot, report_markdown, analysis_version)
  values (date '2026-11-30', date '2026-12-06', 1, 'superseded', 'passed',
          '{}'::jsonb, 'first reading', 'probe'),
         (date '2026-11-30', date '2026-12-06', 2, 'published', 'passed',
          '{}'::jsonb, 'second reading', 'probe');

  insert into fitness.coach_weekly_reports
    (week_start, week_end, report_version, status, verifier_status,
     data_snapshot, report_markdown, analysis_version)
  values (date '2026-11-30', date '2026-12-06', 3, 'published', 'passed',
          '{}'::jsonb, 'third reading', 'probe');
  raise exception 'CHECK FAILED: a week took two published reports';
exception
  when unique_violation then raise notice 'ok: one published report per week';
end $$;

select week_start, report_version, status, report_markdown
  from fitness.coach_weekly_reports
 where analysis_version = 'probe'
 order by report_version;

-- ---------------------------------------------------------------------------
-- 4. Clear the probes. Expect two rows removed and an empty table.
-- ---------------------------------------------------------------------------
delete from fitness.coach_weekly_reports where analysis_version = 'probe';

select count(*) as reports_remaining from fitness.coach_weekly_reports;
