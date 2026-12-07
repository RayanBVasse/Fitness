-- ============================================================================
-- Fitness Observatory — the week's two headlines
--
-- A weekly report says a great deal, and two of its sentences are the ones
-- read first: what went well, and what is being missed. The reference report
-- buried both in prose under "Coach's verdict", where a reader scanning on a
-- Wednesday will not find them.
--
-- Structured rather than parsed out of the narrative. Pulling "Standout win:"
-- from markdown works until the writer phrases it differently once, and then
-- the card is silently empty with nobody the wiser.
--
-- Nullable: a week may have neither. An invented standout is worse than none,
-- and a warning manufactured to fill a card is how a quiet week starts
-- reading as a bad one.
-- ============================================================================

alter table fitness.coach_weekly_reports
  add column if not exists verdict jsonb;

comment on column fitness.coach_weekly_reports.verdict is
  'Optional {standout, warning}, each {title, detail, evidence[]}. Null where '
  'the week had neither. Never inferred from the narrative.';

-- ---------------------------------------------------------------------------
-- Verify. Expect one row, and null rather than an empty object.
-- ---------------------------------------------------------------------------
select count(*) filter (where verdict is null)     as without_verdict,
       count(*) filter (where verdict is not null) as with_verdict
  from fitness.coach_weekly_reports;
