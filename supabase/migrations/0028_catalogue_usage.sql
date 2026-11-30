-- ============================================================================
-- Fitness Observatory — how much history each catalogue entry is holding
--
-- The workout editor has to answer one question before it offers any button:
-- how many records point at this thing? An exercise nothing has ever used can
-- be deleted outright, which is what you want after typing a name wrong. An
-- exercise with four hundred sets behind it cannot be deleted at all, and the
-- editor must say so rather than offer a button the database will refuse.
--
-- That refusal is already real. `hypertrophy_sets.exercise_id` is a NOT NULL
-- reference with no ON DELETE clause, so Postgres restricts the delete; the
-- same holds for snatch variations and skill variations. This view does not
-- add the protection. It makes the protection legible, so the screen can show
-- "412 sets logged · retire only" instead of a failed request.
--
-- It also decides the wording on a rename. Renaming relabels every past
-- record, which is right for a typo and wrong for a different exercise, and
-- the count is how the editor knows whether to say so.
--
-- Counted per catalogue, in the terms of that catalogue:
--
--   exercises         sets logged, plus notes written about the exercise
--   muscle_groups     the exercises filed under it
--   skills            the variations filed under it
--   skill_variations  entries logged, plus notes about the variation
--   assistance_types  entries logged with that assistance
--   snatch_variations blocks logged at that variation
--   failure_modes     blocks and attempts that named it
--   snatch_tags       blocks and attempts tagged with it
--   gyms              sessions at that gym
--
-- snatch_weight_presets is absent on purpose: nothing references it. A preset
-- is a convenience list of loads for the keypad, and `snatch_blocks.weight_kg`
-- is a number rather than a foreign key, so changing the list cannot touch a
-- single recorded lift. The editor treats a missing row as zero.
--
-- A view, not a table. Nothing here is a new fact — it is a count of facts
-- already recorded, and a count that could go stale is worse than no count
-- when it is what a delete button reads.
-- ============================================================================

create or replace view fitness.v_catalogue_usage as
  select 'exercises'::text as catalogue,
         e.id::int         as item_id,
         (select count(*) from fitness.hypertrophy_sets s where s.exercise_id = e.id)
       + (select count(*) from fitness.context_notes   n where n.exercise_id = e.id) as records
    from fitness.exercises e

  union all
  select 'muscle_groups', g.id::int,
         (select count(*) from fitness.exercises e where e.muscle_group_id = g.id)
    from fitness.muscle_groups g

  union all
  select 'skills', k.id::int,
         (select count(*) from fitness.skill_variations v where v.skill_id = k.id)
    from fitness.skills k

  union all
  select 'skill_variations', v.id::int,
         (select count(*) from fitness.calisthenics_entries c where c.skill_variation_id = v.id)
       + (select count(*) from fitness.context_notes       n where n.skill_variation_id = v.id)
    from fitness.skill_variations v

  union all
  select 'assistance_types', a.id::int,
         (select count(*) from fitness.calisthenics_entries c where c.assistance_id = a.id)
    from fitness.assistance_types a

  union all
  select 'snatch_variations', sv.id::int,
         (select count(*) from fitness.snatch_blocks b where b.variation_id = sv.id)
    from fitness.snatch_variations sv

  union all
  select 'failure_modes', f.id::int,
         (select count(*) from fitness.snatch_blocks   b where b.failure_mode_id = f.id)
       + (select count(*) from fitness.snatch_attempts a where a.failure_mode_id = f.id)
    from fitness.failure_modes f

  union all
  select 'snatch_tags', t.id::int,
         (select count(*) from fitness.snatch_block_tags   bt where bt.tag_id = t.id)
       + (select count(*) from fitness.snatch_attempt_tags at where at.tag_id = t.id)
    from fitness.snatch_tags t

  union all
  select 'gyms', gy.id::int,
         (select count(*) from fitness.sessions s where s.gym_id = gy.id)
    from fitness.gyms gy;

-- 0006 set default privileges, and 0022 created a view without a grant and
-- reads fine. Stated anyway: a silent permission error here comes back through
-- safeRead as an empty list, and an empty list reads as "nothing uses this".
grant select on fitness.v_catalogue_usage to service_role;

-- ---------------------------------------------------------------------------
-- Verify.
--
-- 1. Every catalogue is represented, and the row count per catalogue matches
--    the table it counts over.
-- ---------------------------------------------------------------------------
select u.catalogue, count(*) as items, sum(u.records) as records
  from fitness.v_catalogue_usage u
 group by u.catalogue
 order by u.catalogue;

-- ---------------------------------------------------------------------------
-- 2. The exercise totals reconcile with the sets table. Expect one row, with
--    both columns equal: every logged set belongs to exactly one exercise, so
--    the per-exercise counts must sum to the whole.
-- ---------------------------------------------------------------------------
select (select sum(u.records) from fitness.v_catalogue_usage u where u.catalogue = 'exercises')
         as counted_by_view,
       (select count(*) from fitness.hypertrophy_sets)
     + (select count(*) from fitness.context_notes where exercise_id is not null)
         as counted_directly;

-- ---------------------------------------------------------------------------
-- 3. What the editor will be allowed to delete: everything holding nothing.
--    These are safe to remove outright; everything else can only be retired.
-- ---------------------------------------------------------------------------
select u.catalogue, count(*) as deletable
  from fitness.v_catalogue_usage u
 where u.records = 0
 group by u.catalogue
 order by u.catalogue;
