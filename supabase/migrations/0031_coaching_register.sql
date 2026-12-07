-- ============================================================================
-- Fitness Observatory — the register's third kind
--
-- 0027 split the register into what you were told (a recommendation, asked
-- whether you did it) and what you think is true (a hypothesis, asked what
-- the evidence showed). A year of weekly reports produces a third thing that
-- is neither: "direct triceps work has dropped below its baseline again" is
-- not advice and not a theory. It is a pattern somebody noticed more than
-- once, and it has no home.
--
-- Filed as a hypothesis it acquires a claim it does not make. Filed as a
-- recommendation it acquires an instruction nobody gave. Left out of the
-- register it is noticed again next month by a reader with no memory of the
-- last time — which is the thing the register exists to stop.
--
-- An observation does not get `followed`: there is nothing to comply with.
-- It does not get an outcome either, until somebody decides what it means,
-- and deciding is what promotes it into a hypothesis.
--
-- Two columns besides. `evidence_strength` records how much is behind it,
-- said rather than implied by how confidently it is worded.
-- `last_reviewed_on` records when it was last looked at, because an
-- observation nobody has revisited for three months is a different thing
-- from one confirmed last Sunday, and the register cannot show that
-- difference without the date.
--
-- A NOTE ON RUNNING THIS
--
-- `alter type ... add value` commits the new label but cannot use it in the
-- same transaction. Nothing below inserts an observation for that reason —
-- the probes read the catalogue instead.
-- ============================================================================

alter type fitness.experiment_kind add value if not exists 'observation';

do $$ begin
  create type fitness.evidence_strength as enum ('single', 'repeated', 'consistent');
exception when duplicate_object then null; end $$;

alter table fitness.experiments
  add column if not exists evidence_strength fitness.evidence_strength,
  add column if not exists last_reviewed_on date;

comment on column fitness.experiments.evidence_strength is
  'How much sits behind it: one occasion, seen again, or holding throughout. '
  'Null where nobody has said. Never inferred from the wording.';

comment on column fitness.experiments.last_reviewed_on is
  'When this was last looked at. An observation nobody has revisited in three '
  'months is not the same as one confirmed on Sunday.';

-- An observation is noticed, not complied with and not concluded. The
-- existing constraint already confines `followed` to recommendations; this
-- keeps a verdict off the things nobody has judged yet.
do $$ begin
  alter table fitness.experiments
    add constraint experiments_observations_are_not_verdicts check (
      kind <> 'observation' or outcome is null
    );
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------------
-- Verify.
--
-- 1. The enum holds three kinds, in order. Expect hypothesis, recommendation,
--    observation.
-- ---------------------------------------------------------------------------
select e.enumlabel, e.enumsortorder
  from pg_enum e
  join pg_type t on t.oid = e.enumtypid
  join pg_namespace n on n.oid = t.typnamespace
 where n.nspname = 'fitness' and t.typname = 'experiment_kind'
 order by e.enumsortorder;

-- ---------------------------------------------------------------------------
-- 2. The new columns exist and every existing row is untouched by them.
--    Expect the register's current size, and nulls throughout.
-- ---------------------------------------------------------------------------
select count(*)                                          as entries,
       count(evidence_strength)                          as with_strength,
       count(last_reviewed_on)                           as with_review_date,
       count(*) filter (where kind = 'hypothesis')       as hypotheses,
       count(*) filter (where kind = 'recommendation')   as recommendations
  from fitness.experiments;
