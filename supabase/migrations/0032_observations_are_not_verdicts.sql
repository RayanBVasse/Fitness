-- ============================================================================
-- Fitness Observatory — an observation is noticed, not judged
--
-- The constraint that belongs with 0031, in a migration of its own because
-- it could not run in that one. `alter type ... add value` commits the new
-- label, but nothing may mention it until that commit has landed — a check
-- constraint naming 'observation' is as much a use as an insert, and
-- Postgres refuses it with 55P04. Splitting is the whole fix; the rule is
-- unchanged.
--
-- The rule: an observation carries no outcome. 0027's constraint already
-- confines `followed` to recommendations, so advice is the only thing asked
-- whether it was taken. This is the other half — a pattern somebody noticed
-- has not been judged, and deciding what it means is exactly what turns it
-- into a hypothesis or a recommendation. A verdict sitting on one would be a
-- conclusion nobody drew.
--
-- Run 0031 first. It is idempotent, so re-running it after the failed
-- attempt is safe and is how to get the label committed.
-- ============================================================================

do $$ begin
  alter table fitness.experiments
    add constraint experiments_observations_are_not_verdicts check (
      kind <> 'observation' or outcome is null
    );
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------------
-- Verify.
--
-- 1. An observation with a verdict is refused. Expect the notice.
--    This is the probe 0031 could not run: the label is committed now.
-- ---------------------------------------------------------------------------
do $$
begin
  insert into fitness.experiments
    (kind, title, statement, measurement, status, outcome)
  values ('observation', 'probe', 'probe', 'probe', 'concluded', 'supported');
  raise exception 'CHECK FAILED: an observation was given a verdict';
exception
  when check_violation then raise notice 'ok: an observation carries no verdict';
end $$;

-- ---------------------------------------------------------------------------
-- 2. One without a verdict is accepted, and then removed. Expect the notice
--    and a register the size it was.
-- ---------------------------------------------------------------------------
do $$
begin
  insert into fitness.experiments
    (kind, title, statement, measurement, status)
  values ('observation', 'probe', 'probe', 'probe', 'collecting');
  raise notice 'ok: an observation without a verdict is accepted';
end $$;

delete from fitness.experiments where title = 'probe' and statement = 'probe';

select count(*)                                        as entries,
       count(*) filter (where kind = 'observation')    as observations
  from fitness.experiments;
