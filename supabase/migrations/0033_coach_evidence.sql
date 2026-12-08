-- ============================================================================
-- Fitness Observatory — the scientific library, and the findings that cite it
--
-- WHY NOTHING IS SEEDED HERE
--
-- The library exists so the Coach cannot invent a reference. Filling it from
-- a language model's memory would do exactly the thing it is built to stop:
-- a plausible author, a plausible year, a DOI that resolves to something
-- else or to nothing. A fabricated citation inside the anti-fabrication
-- feature is worse than an empty table, because the empty table is honest.
--
-- So the table ships empty and `verified_at` is the gate. A row without it
-- is a draft: it can be written, read and edited, and the Coach may not cite
-- it. Verification means the identifier was resolved against a registrar and
-- the citation stored is the one that came back — not one anybody typed from
-- memory. `verified_from` records which registrar said so.
--
-- WHAT A SOURCE HAS TO CARRY
--
-- Population and limitations are columns rather than prose because they are
-- the two things that decide whether a finding transfers. A hypertrophy
-- result from untrained undergraduates over eight weeks is not evidence
-- about a trained athlete in a deficit, and a library that stores the
-- conclusion without the population invites exactly that leap.
--
-- FINDINGS
--
-- The panel's output, kept rather than recomputed on sight, so that what it
-- said last Tuesday can be read next Tuesday. Provisional by nature: a new
-- run supersedes the last. They are not priorities — those live in
-- fitness.experiments, where follow-through is recorded — and nothing here
-- changes an approved one.
--
-- `confidence` has four values and the fourth is an answer. `insufficient`
-- is not a weak yes; it is the statement that the records cannot settle it.
-- ============================================================================

do $$ begin
  create type fitness.evidence_kind as enum ('study', 'review', 'position_statement');
exception when duplicate_object then null; end $$;

do $$ begin
  create type fitness.finding_confidence as enum ('high', 'moderate', 'low', 'insufficient');
exception when duplicate_object then null; end $$;

do $$ begin
  create type fitness.finding_action as enum ('maintain', 'monitor', 'modify', 'investigate');
exception when duplicate_object then null; end $$;

create table if not exists fitness.coach_evidence (
  id              uuid primary key default gen_random_uuid(),
  kind            fitness.evidence_kind not null default 'study',

  -- One identifier, and it is the key. Two rows for one paper would let the
  -- Coach cite the same study twice as if it were two.
  identifier_type text not null check (identifier_type in ('doi', 'pmid')),
  identifier      text not null,

  -- As the registrar returned it. Not retyped, not reformatted.
  citation        text not null,
  title           text not null,
  authors         text,
  year            smallint,
  journal         text,

  -- What it looked at, who it looked at, and what it cannot support.
  key_findings    text not null,
  population      text,
  limitations     text,

  -- resistance_training, olympic_lifting, calisthenics, energy_restriction,
  -- recovery. Free text so a topic can be added without a migration.
  topics          text[] not null default '{}',

  -- Null means draft, and a draft may not be cited. This is the whole gate.
  verified_at     timestamptz,
  verified_from   text,

  notes           text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),

  unique (identifier_type, identifier),
  constraint coach_evidence_identifier_not_blank
    check (length(btrim(identifier)) > 0),
  constraint coach_evidence_citation_not_blank
    check (length(btrim(citation)) > 0),
  -- A verification with no source is somebody's word for it.
  constraint coach_evidence_verification_names_its_source
    check (verified_at is null or length(btrim(coalesce(verified_from, ''))) > 0)
);

create index if not exists coach_evidence_verified_idx
  on fitness.coach_evidence (verified_at) where verified_at is not null;

create table if not exists fitness.coach_findings (
  id              uuid primary key default gen_random_uuid(),
  generated_at    timestamptz not null default now(),
  /** Runs supersede each other; the previous one stays readable. */
  run_id          uuid not null,
  superseded      boolean not null default false,

  rank            smallint not null check (rank between 1 and 5),
  workstream      fitness.workstream,
  headline        text not null,

  -- The measurements it rests on, with their window and their n. Copied from
  -- the analysis rather than recomputed, so an old finding can be read
  -- beside the numbers it was made from.
  evidence        jsonb not null default '{}'::jsonb,
  interpretation  text,

  confidence      fitness.finding_confidence not null,
  confidence_note text,
  action          fitness.finding_action not null default 'monitor',

  created_at      timestamptz not null default now(),

  constraint coach_findings_headline_not_blank check (length(btrim(headline)) > 0),
  unique (run_id, rank)
);

create index if not exists coach_findings_live_idx
  on fitness.coach_findings (generated_at desc) where not superseded;

-- Which sources a finding leaned on. A join table rather than an array, so a
-- citation cannot point at a row that is gone.
create table if not exists fitness.coach_finding_sources (
  finding_id  uuid not null references fitness.coach_findings(id) on delete cascade,
  evidence_id uuid not null references fitness.coach_evidence(id) on delete restrict,
  primary key (finding_id, evidence_id)
);

drop trigger if exists touch_coach_evidence on fitness.coach_evidence;
create trigger touch_coach_evidence
  before update on fitness.coach_evidence
  for each row execute function fitness.touch_updated_at();

grant all privileges on fitness.coach_evidence to service_role;
grant all privileges on fitness.coach_findings to service_role;
grant all privileges on fitness.coach_finding_sources to service_role;

-- ---------------------------------------------------------------------------
-- Verify.
--
-- 1. A verification with no source named is refused. Expect the notice.
-- ---------------------------------------------------------------------------
do $$
begin
  insert into fitness.coach_evidence
    (identifier_type, identifier, citation, title, key_findings, verified_at)
  values ('doi', 'probe/1', 'probe', 'probe', 'probe', now());
  raise exception 'CHECK FAILED: a source was verified by nobody';
exception
  when check_violation then raise notice 'ok: a verification names its source';
end $$;

-- ---------------------------------------------------------------------------
-- 2. One paper, one row. Expect the notice.
-- ---------------------------------------------------------------------------
do $$
begin
  insert into fitness.coach_evidence
    (identifier_type, identifier, citation, title, key_findings)
  values ('doi', 'probe/2', 'probe', 'probe', 'probe'),
         ('doi', 'probe/2', 'probe again', 'probe', 'probe');
  raise exception 'CHECK FAILED: one paper took two rows';
exception
  when unique_violation then raise notice 'ok: one identifier, one source';
end $$;

delete from fitness.coach_evidence where identifier like 'probe/%';

-- ---------------------------------------------------------------------------
-- 3. The library starts empty, and nothing is citable. Expect 0 and 0.
--    It stays that way until sources are verified against a registrar.
-- ---------------------------------------------------------------------------
select count(*)                                      as sources,
       count(*) filter (where verified_at is not null) as citable
  from fitness.coach_evidence;
