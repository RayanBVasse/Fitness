"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { write } from "@/lib/write";
import { Card, Empty, SectionTitle } from "@/components/ui";
import { gymColour } from "@/components/design";
import { ItemEditor, type CatalogueItem, type ItemKind } from "@/components/workouts/ItemEditor";
import type { Catalogues } from "@/lib/queries";
import { WORKSTREAM_LABELS, type WeightPreset, type Workstream } from "@/lib/types";

/**
 * The workout editor: every list the loggers choose from, in one place.
 *
 * What it shows first is how much history each entry is holding, because
 * that is what decides whether it can ever be deleted — an exercise with
 * four hundred sets behind it cannot be, and the database refuses it
 * whatever a button says. The counts come from v_catalogue_usage.
 *
 * Every list on it is editable.
 *
 * Retired entries are shown rather than hidden. This is the one screen whose
 * job is to say what has been taken out of circulation, and later to put it
 * back; everywhere else they are filtered out at the picker.
 */

type Tab = Workstream | "shared";

const TABS: { key: Tab; label: string }[] = [
  { key: "snatch", label: WORKSTREAM_LABELS.snatch },
  { key: "hypertrophy", label: WORKSTREAM_LABELS.hypertrophy },
  { key: "calisthenics", label: WORKSTREAM_LABELS.calisthenics },
  { key: "shared", label: "Gyms" },
];

/** What a record means in each catalogue's own terms. */
const UNIT: Record<string, [one: string, many: string]> = {
  exercises: ["record", "records"],
  muscle_groups: ["exercise", "exercises"],
  skills: ["variation", "variations"],
  skill_variations: ["record", "records"],
  assistance_types: ["entry", "entries"],
  snatch_variations: ["block", "blocks"],
  failure_modes: ["record", "records"],
  snatch_tags: ["use", "uses"],
  gyms: ["session", "sessions"],
};

/** What the editor column is pointed at. `id` null means adding one. */
type Selection = {
  kind: ItemKind;
  id: number | null;
  /** The muscle group or skill a new entry is being added inside. */
  parentId?: number | null;
};

/** Which list each kind lives in, for looking the entry and its count up. */
const OF: Record<ItemKind, string> = {
  exercise: "exercises",
  muscle_group: "muscle_groups",
  skill: "skills",
  skill_variation: "skill_variations",
  assistance_type: "assistance_types",
  snatch_variation: "snatch_variations",
  failure_mode: "failure_modes",
  snatch_tag: "snatch_tags",
  gym: "gyms",
};

export function WorkoutEditor({
  initialTab,
  ...catalogues
}: Catalogues & { initialTab?: string }) {
  const [tab, setTab] = useState<Tab>(
    TABS.some((t) => t.key === initialTab) ? (initialTab as Tab) : "hypertrophy",
  );
  const [selected, setSelected] = useState<Selection | null>(null);
  const { usage, usageError } = catalogues;

  const count = (catalogue: string, id: number) => usage[catalogue]?.[id] ?? 0;

  const lists: Record<ItemKind, CatalogueItem[]> = {
    exercise: catalogues.exercises,
    muscle_group: catalogues.muscleGroups,
    skill: catalogues.skills,
    skill_variation: catalogues.skillVariations,
    assistance_type: catalogues.assistanceTypes,
    snatch_variation: catalogues.snatchVariations,
    failure_mode: catalogues.failureModes,
    snatch_tag: catalogues.snatchTags,
    gym: catalogues.gyms,
  };

  const chosen =
    selected === null || selected.id === null
      ? null
      : (lists[selected.kind].find((row) => row.id === selected.id) ?? null);

  /** The editor column, the same on every editable tab. */
  const editor = (emptyPrompt: React.ReactNode) => (
    <div className="min-[900px]:sticky min-[900px]:top-4">
      <Card>
        {selected ? (
          <ItemEditor
            kind={selected.kind}
            item={chosen}
            records={selected.id === null ? 0 : count(OF[selected.kind], selected.id)}
            muscleGroups={catalogues.muscleGroups}
            muscleRegions={catalogues.muscleRegions}
            skills={catalogues.skills}
            defaultParentId={selected.parentId ?? null}
            onDone={() => setSelected(null)}
          />
        ) : (
          emptyPrompt
        )}
      </Card>
    </div>
  );

  return (
    <div className="mx-auto max-w-[1120px] space-y-3.5 pt-5">
      <header>
        <h1 className="text-[26px] font-extrabold leading-tight">Workout editor</h1>
        <p className="mt-0.5 text-sm text-text-dim">
          Everything the loggers offer. Nothing holding a record is ever deleted — it is
          retired, and goes on naming what it already holds.
        </p>
      </header>

      {usageError ? (
        <Card>
          <SectionTitle tone="var(--missed)">Counts unavailable</SectionTitle>
          <p className="text-sm leading-snug">
            <code className="text-[12px]">v_catalogue_usage</code> could not be read, so every
            count below shows nothing. That is the view, not your data — run migration 0028.
          </p>
          <p className="mt-1.5 text-[11px] text-text-faint">{usageError}</p>
        </Card>
      ) : null}

      <div role="tablist" aria-label="Workstream" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {TABS.map(({ key, label }) => {
          const on = tab === key;
          const hue = key === "shared" ? null : `var(--ws-${key})`;
          return (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => setTab(key)}
              className="h-[46px] rounded-xl border px-1 text-sm font-bold"
              style={
                on
                  ? {
                      background: hue ?? "var(--text)",
                      borderColor: hue ?? "var(--text)",
                      color: "var(--accent-text)",
                    }
                  : {
                      background: hue ? `var(--ws-${key}-tint)` : "var(--surface-2)",
                      borderColor: hue ? `var(--ws-${key}-line)` : "var(--border)",
                      color: hue ? `var(--ws-${key}-fg)` : "var(--text-dim)",
                    }
              }
            >
              {label}
            </button>
          );
        })}
      </div>

      {tab === "hypertrophy" ? (
        <div className="grid grid-cols-1 items-start gap-3.5 min-[900px]:grid-cols-[1.6fr_1fr]">
          <div className="space-y-3.5">
            <Hypertrophy
              catalogues={catalogues}
              count={count}
              selected={selected}
              onSelect={setSelected}
            />
          </div>
          {editor(
            <>
              <SectionTitle>Edit</SectionTitle>
              <p className="text-sm leading-snug text-text-dim">
                Choose an exercise or a muscle group to change it, or add one.
              </p>
              <AddButton onClick={() => setSelected({ kind: "muscle_group", id: null })}>
                + New muscle group
              </AddButton>
            </>,
          )}
        </div>
      ) : tab === "calisthenics" ? (
        <div className="grid grid-cols-1 items-start gap-3.5 min-[900px]:grid-cols-[1.6fr_1fr]">
          <div className="space-y-3.5">
            <Calisthenics
              catalogues={catalogues}
              count={count}
              selected={selected}
              onSelect={setSelected}
            />
          </div>
          {editor(
            <>
              <SectionTitle>Edit</SectionTitle>
              <p className="text-sm leading-snug text-text-dim">
                Choose a skill, a variation or an assistance to change it, or add one.
              </p>
              <AddButton onClick={() => setSelected({ kind: "skill", id: null })}>
                + New skill
              </AddButton>
              <AddButton onClick={() => setSelected({ kind: "assistance_type", id: null })}>
                + New assistance
              </AddButton>
            </>,
          )}
        </div>
      ) : tab === "snatch" ? (
        <div className="grid grid-cols-1 items-start gap-3.5 min-[900px]:grid-cols-[1.6fr_1fr]">
          <div className="space-y-3.5">
            <Snatch
              catalogues={catalogues}
              count={count}
              selected={selected}
              onSelect={setSelected}
            />
          </div>
          {editor(
            <>
              <SectionTitle>Edit</SectionTitle>
              <p className="text-sm leading-snug text-text-dim">
                Choose a variation, a failure mode or a tag to change it, or add one.
              </p>
              <AddButton onClick={() => setSelected({ kind: "snatch_variation", id: null })}>
                + New variation
              </AddButton>
              <AddButton onClick={() => setSelected({ kind: "failure_mode", id: null })}>
                + New failure mode
              </AddButton>
              <AddButton onClick={() => setSelected({ kind: "snatch_tag", id: null })}>
                + New tag
              </AddButton>
            </>,
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 items-start gap-3.5 min-[900px]:grid-cols-[1.6fr_1fr]">
          <div className="space-y-3.5">
            <Shared
              catalogues={catalogues}
              count={count}
              selected={selected}
              onSelect={setSelected}
            />
          </div>
          {editor(
            <>
              <SectionTitle>Edit</SectionTitle>
              <p className="text-sm leading-snug text-text-dim">
                Choose a gym to rename or retire it, or add one.
              </p>
              <AddButton onClick={() => setSelected({ kind: "gym", id: null })}>
                + New gym
              </AddButton>
            </>,
          )}
        </div>
      )}
    </div>
  );
}

function AddButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="mt-2 min-h-[40px] w-full rounded-[var(--radius)] border border-dashed border-border text-sm font-semibold text-text-dim"
    >
      {children}
    </button>
  );
}

type Counter = (catalogue: string, id: number) => number;
type Part = { catalogues: Catalogues; count: Counter };

/* -------------------------------------------------------------------------
 * One row. Name on the left with whatever it needs saying about it, and on
 * the right what it is holding — which is the number that will decide what
 * the next phase may offer.
 * ---------------------------------------------------------------------- */
function Row({
  name,
  retired,
  notes,
  records,
  catalogue,
  dot,
  onSelect,
  selected,
}: {
  name: string;
  retired: boolean;
  /** Short facts about the entry, shown after the name. */
  notes?: (string | null | false)[];
  records: number;
  catalogue: string;
  /** A colour the entry carries elsewhere in the app, such as a gym's. */
  dot?: string;
  /** Given where the list is editable. Without it the row is text. */
  onSelect?: () => void;
  selected?: boolean;
}) {
  const [one, many] = UNIT[catalogue] ?? ["record", "records"];
  const said = notes?.filter((n): n is string => Boolean(n)) ?? [];

  const Tag = onSelect ? "button" : "span";

  return (
    <li className="border-t border-border first:border-t-0">
      <Tag
        {...(onSelect
          ? { type: "button" as const, onClick: onSelect, "aria-pressed": Boolean(selected) }
          : {})}
        className={`flex w-full items-baseline justify-between gap-3 py-2 text-left ${
          onSelect ? "rounded-[var(--radius)] px-1.5 -mx-1.5" : ""
        }`}
        style={selected ? { background: "var(--surface-2)" } : undefined}
      >
      <span className="min-w-0">
        {dot ? (
          <span
            className="mr-1.5 inline-block h-2 w-2 rounded-full align-middle"
            style={{ background: dot, opacity: retired ? 0.4 : 1 }}
            aria-hidden
          />
        ) : null}
        <span
          className="text-sm font-semibold"
          style={{ color: retired ? "var(--text-faint)" : "var(--text)" }}
        >
          {name}
        </span>
        {retired ? (
          <span
            className="ml-2 rounded-full px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide"
            style={{ background: "var(--surface-2)", color: "var(--text-faint)" }}
          >
            retired
          </span>
        ) : null}
        {said.length > 0 ? (
          <span className="ml-2 text-[11px] text-text-faint">{said.join(" · ")}</span>
        ) : null}
      </span>
      <span
        className="tnum shrink-0 text-[11px]"
        style={{ color: records > 0 ? "var(--text-dim)" : "var(--text-faint)" }}
      >
        {records > 0 ? `${records} ${records === 1 ? one : many}` : "nothing yet"}
      </span>
      </Tag>
    </li>
  );
}

function List({ children }: { children: React.ReactNode }) {
  return <ul className="mt-1">{children}</ul>;
}

/* ---- hypertrophy ------------------------------------------------------- */
function Hypertrophy({
  catalogues,
  count,
  selected,
  onSelect,
}: Part & {
  selected: Selection | null;
  onSelect: (selection: Selection) => void;
}) {
  const { exercises, muscleGroups, muscleRegions } = catalogues;

  // Groups in the order the pickers show them: by region, then whatever the
  // regions leave out. A group in no region is reachable only under "All",
  // which is worth seeing on this screen rather than discovering later.
  const inRegions = new Set(muscleRegions.flatMap((r) => r.groups));
  const ordered = [
    ...muscleRegions.map((region) => ({
      region: region.name,
      groups: region.groups
        .map((slug) => muscleGroups.find((g) => g.slug === slug))
        .filter((g): g is NonNullable<typeof g> => Boolean(g)),
    })),
    {
      region: "In no region",
      groups: muscleGroups.filter((g) => !inRegions.has(g.slug)),
    },
  ].filter((r) => r.groups.length > 0);

  return (
    <>
      {ordered.map(({ region, groups }) => (
        <Card key={region}>
          <SectionTitle
            aside={region === "In no region" ? "reachable only under All" : undefined}
          >
            {region}
          </SectionTitle>
          {groups.map((group) => {
            const rows = exercises.filter((e) => e.muscle_group_id === group.id);
            return (
              <div key={group.id} className="mt-2 first:mt-0">
                <div className="flex items-baseline justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onSelect({ kind: "muscle_group", id: group.id })}
                    aria-pressed={selected?.kind === "muscle_group" && selected.id === group.id}
                    className="text-[11px] font-bold uppercase tracking-wide underline-offset-2 hover:underline"
                    style={{ color: group.is_active ? "var(--text-dim)" : "var(--text-faint)" }}
                  >
                    {group.name}
                    {group.is_active ? "" : " · retired"}
                  </button>
                  <span className="tnum text-[11px] text-text-faint">
                    {rows.length} {rows.length === 1 ? "exercise" : "exercises"}
                  </span>
                </div>
                {rows.length === 0 ? (
                  <Empty>Nothing filed here yet.</Empty>
                ) : (
                  <List>
                    {rows.map((e) => (
                      <Row
                        key={e.id}
                        name={e.name}
                        retired={!e.is_active}
                        notes={[e.is_unilateral && "one side at a time"]}
                        records={count("exercises", e.id)}
                        catalogue="exercises"
                        selected={selected?.kind === "exercise" && selected.id === e.id}
                        onSelect={() => onSelect({ kind: "exercise", id: e.id })}
                      />
                    ))}
                  </List>
                )}
                <button
                  type="button"
                  onClick={() =>
                    onSelect({ kind: "exercise", id: null, parentId: group.id })
                  }
                  className="mt-1 text-[11px] font-semibold text-text-faint underline underline-offset-2"
                >
                  + New exercise in {group.name}
                </button>
              </div>
            );
          })}
        </Card>
      ))}
    </>
  );
}

/* ---- calisthenics ------------------------------------------------------ */
function Calisthenics({
  catalogues,
  count,
  selected,
  onSelect,
}: Part & {
  selected: Selection | null;
  onSelect: (selection: Selection) => void;
}) {
  const { skills, skillVariations, assistanceTypes } = catalogues;

  return (
    <>
      {skills.map((skill) => {
        const rows = skillVariations.filter((v) => v.skill_id === skill.id);
        return (
          <Card key={skill.id}>
            <SectionTitle
              aside={`${rows.length} ${rows.length === 1 ? "variation" : "variations"}`}
            >
              <button
                type="button"
                onClick={() => onSelect({ kind: "skill", id: skill.id })}
                aria-pressed={selected?.kind === "skill" && selected.id === skill.id}
                className="uppercase underline-offset-2 hover:underline"
              >
                {skill.name}
                {skill.is_active ? "" : " · retired"}
              </button>
            </SectionTitle>
            {rows.length === 0 ? (
              <Empty>No variations yet.</Empty>
            ) : (
              <List>
                {rows.map((v) => (
                  <Row
                    key={v.id}
                    name={v.name}
                    retired={!v.is_active}
                    notes={[
                      // Level ranks inside this skill only. Said as "L3"
                      // here, as the logger says it.
                      v.difficulty != null && `L${v.difficulty}`,
                      v.min_hold_seconds != null && `holds ${v.min_hold_seconds}s`,
                      v.requires_no_kick && "no kick",
                      v.requires_controlled_ascent && "controlled up",
                      v.requires_controlled_descent && "controlled down",
                    ]}
                    records={count("skill_variations", v.id)}
                    catalogue="skill_variations"
                    selected={selected?.kind === "skill_variation" && selected.id === v.id}
                    onSelect={() => onSelect({ kind: "skill_variation", id: v.id })}
                  />
                ))}
              </List>
            )}
            <button
              type="button"
              onClick={() =>
                onSelect({ kind: "skill_variation", id: null, parentId: skill.id })
              }
              className="mt-1 text-[11px] font-semibold text-text-faint underline underline-offset-2"
            >
              + New variation of {skill.name}
            </button>
          </Card>
        );
      })}

      <Card>
        <SectionTitle>Assistance</SectionTitle>
        <List>
          {assistanceTypes.map((a) => (
            <Row
              key={a.id}
              name={a.name}
              retired={!a.is_active}
              records={count("assistance_types", a.id)}
              catalogue="assistance_types"
              selected={selected?.kind === "assistance_type" && selected.id === a.id}
              onSelect={() => onSelect({ kind: "assistance_type", id: a.id })}
            />
          ))}
        </List>
      </Card>
    </>
  );
}

/* ---- snatch ------------------------------------------------------------ */
function Snatch({
  catalogues,
  count,
  selected,
  onSelect,
}: Part & {
  selected: Selection | null;
  onSelect: (selection: Selection) => void;
}) {
  const { snatchVariations, presets, failureModes, snatchTags } = catalogues;

  return (
    <>
      <Card>
        <SectionTitle>Variations</SectionTitle>
        <p className="text-[11px] leading-snug text-text-dim">
          Whether a variation counts as a full lift decides which blocks a stand rate is
          computed over. Warm-ups, pulls and drills are lifts that do not count.
        </p>
        <List>
          {snatchVariations.map((v) => (
            <Row
              key={v.id}
              name={v.name}
              retired={!v.is_active}
              notes={[v.counts_as_full_lift ? "full lift" : "not a full lift"]}
              records={count("snatch_variations", v.id)}
              catalogue="snatch_variations"
              selected={selected?.kind === "snatch_variation" && selected.id === v.id}
              onSelect={() => onSelect({ kind: "snatch_variation", id: v.id })}
            />
          ))}
        </List>
      </Card>

      <Card>
        <SectionTitle aside="nothing references these">Weight presets</SectionTitle>
        <p className="text-[11px] leading-snug text-text-dim">
          The keypad&rsquo;s loads. A block records its weight as a number, not as a reference
          to this list, so changing it cannot touch a lift already logged.
        </p>
        <Presets presets={presets} />
      </Card>

      <Card>
        <SectionTitle>Failure modes</SectionTitle>
        <List>
          {failureModes.map((f) => (
            <Row
              key={f.id}
              name={f.name}
              retired={!f.is_active}
              notes={[f.implies_received && "the bar was received overhead"]}
              records={count("failure_modes", f.id)}
              catalogue="failure_modes"
              selected={selected?.kind === "failure_mode" && selected.id === f.id}
              onSelect={() => onSelect({ kind: "failure_mode", id: f.id })}
            />
          ))}
        </List>
      </Card>

      <Card>
        <SectionTitle>Technique tags</SectionTitle>
        <List>
          {snatchTags.map((t) => (
            <Row
              key={t.id}
              name={t.name}
              retired={!t.is_active}
              notes={[t.kind]}
              records={count("snatch_tags", t.id)}
              catalogue="snatch_tags"
              selected={selected?.kind === "snatch_tag" && selected.id === t.id}
              onSelect={() => onSelect({ kind: "snatch_tag", id: t.id })}
            />
          ))}
        </List>
      </Card>
    </>
  );
}

/* -------------------------------------------------------------------------
 * The keypad's loads.
 *
 * Not in the editor column, because a load has no name to edit: the weight
 * is the whole of it, and the row is keyed by it. Nothing references the
 * list either — a block records its weight as a number — so every change
 * here is reversible and none of it can reach a lift already logged. That
 * is why these are one tap rather than a form.
 * ---------------------------------------------------------------------- */
function Presets({ presets }: { presets: WeightPreset[] }) {
  const router = useRouter();
  const [busy, startTransition] = useTransition();
  const [adding, setAdding] = useState("");
  const [error, setError] = useState<string | null>(null);

  function run(task: () => Promise<void>) {
    setError(null);
    startTransition(async () => {
      try {
        await task();
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    });
  }

  function add() {
    const weight = Number(adding.trim());
    if (!adding.trim() || !Number.isFinite(weight) || weight <= 0) {
      setError("A load is a number of kilograms.");
      return;
    }
    run(async () => {
      await write({ action: "save_weight_preset", weight_kg: weight });
      setAdding("");
    });
  }

  return (
    <>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {presets.map((preset) => (
          <span key={preset.weight_kg} className="inline-flex items-center">
            <button
              type="button"
              disabled={busy}
              title={preset.is_active ? "Take off the keypad" : "Put back on the keypad"}
              onClick={() =>
                run(async () => {
                  await write({
                    action: "save_weight_preset",
                    weight_kg: Number(preset.weight_kg),
                    is_active: !preset.is_active,
                  });
                })
              }
              className="tnum rounded-l-full border py-1 pl-2.5 pr-1.5 text-xs font-semibold"
              style={{
                borderColor: preset.is_active ? "var(--border)" : "transparent",
                background: preset.is_active ? "var(--surface-2)" : "transparent",
                color: preset.is_active ? "var(--text)" : "var(--text-faint)",
                textDecoration: preset.is_active ? undefined : "line-through",
              }}
            >
              {preset.weight_kg} kg
            </button>
            <button
              type="button"
              disabled={busy}
              aria-label={`Remove ${preset.weight_kg} kg`}
              title={`Remove ${preset.weight_kg} kg`}
              onClick={() =>
                run(async () => {
                  await write({
                    action: "delete_weight_preset",
                    weight_kg: Number(preset.weight_kg),
                  });
                })
              }
              className="rounded-r-full border border-l-0 px-1.5 py-1 text-xs text-text-faint"
              style={{ borderColor: preset.is_active ? "var(--border)" : "transparent" }}
            >
              &times;
            </button>
          </span>
        ))}
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-2">
        <input
          type="number"
          inputMode="decimal"
          step="0.5"
          value={adding}
          onChange={(event) => setAdding(event.target.value)}
          disabled={busy}
          placeholder="55"
          aria-label="A load to add, in kilograms"
          className="tnum h-9 w-20 rounded-[var(--radius)] border border-border bg-surface-2 px-2 text-sm"
        />
        <button
          type="button"
          onClick={add}
          disabled={busy || !adding.trim()}
          className="h-9 rounded-[var(--radius)] border border-border px-3 text-xs font-semibold disabled:opacity-40"
        >
          Add a load
        </button>
        <span className="text-[11px] text-text-faint">
          Tap a load to take it off the keypad; &times; removes it.
        </span>
      </div>

      {error ? (
        <p className="mt-2 text-sm" style={{ color: "var(--missed)" }}>
          {error}
        </p>
      ) : null}
    </>
  );
}

/* ---- shared ------------------------------------------------------------ */
function Shared({
  catalogues,
  count,
  selected,
  onSelect,
}: Part & {
  selected: Selection | null;
  onSelect: (selection: Selection) => void;
}) {
  return (
    <Card>
      <SectionTitle>Gyms</SectionTitle>
      <p className="text-[11px] leading-snug text-text-dim">
        Loads are not comparable across gyms, because the machines differ. Which gym a session
        was at is part of what a set means, so a gym you stop using is retired rather than
        removed.
      </p>
      <List>
        {catalogues.gyms.map((gym) => (
          <Row
            key={gym.id}
            name={gym.name}
            retired={!gym.is_active}
            // The colour its chip carries on Today and the day editor, so
            // this page and the loggers agree about which gym is which.
            dot={gymColour(gym.id)}
            records={count("gyms", gym.id)}
            catalogue="gyms"
            selected={selected?.kind === "gym" && selected.id === gym.id}
            onSelect={() => onSelect({ kind: "gym", id: gym.id })}
          />
        ))}
      </List>
    </Card>
  );
}
