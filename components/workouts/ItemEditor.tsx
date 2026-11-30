"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { write } from "@/lib/write";
import { SectionTitle } from "@/components/ui";
import type {
  AssistanceType,
  Exercise,
  MuscleGroup,
  MuscleRegion,
  Skill,
  SkillVariation,
} from "@/lib/types";

/**
 * One catalogue entry, open for editing.
 *
 * Three things govern what this offers, and all three come from the count of
 * records behind the entry:
 *
 *   nothing  — it can be deleted outright, which is what you want after
 *              typing a name wrong.
 *   anything — it can only be retired. The database refuses the delete; this
 *              says so before the button rather than after it.
 *   anything — a rename relabels every one of those records. Right for a
 *              correction, wrong for a different exercise, so the number is
 *              on screen while you type.
 *
 * Edits are held and written on Save, as the check-in is: a name is typed a
 * character at a time and none of those are facts.
 */

export type ItemKind =
  | "exercise"
  | "muscle_group"
  | "skill"
  | "skill_variation"
  | "assistance_type";

export type CatalogueItem =
  | Exercise
  | MuscleGroup
  | Skill
  | SkillVariation
  | AssistanceType;

type Draft = {
  name: string;
  sortOrder: string;
  /** exercise */
  muscleGroupId: number | null;
  unilateral: boolean;
  /** muscle group: the region slug it sits in, or "" for none. */
  region: string;
  /** skill variation */
  skillId: number | null;
  difficulty: string;
  minHold: string;
  noKick: boolean;
  controlledUp: boolean;
  controlledDown: boolean;
  criteria: string;
};

type Props = {
  kind: ItemKind;
  /** Null when adding. */
  item: CatalogueItem | null;
  records: number;
  muscleGroups: MuscleGroup[];
  muscleRegions: MuscleRegion[];
  skills: Skill[];
  /** Preselected parent when adding from inside one. */
  defaultParentId?: number | null;
  onDone: () => void;
};

const NOUN: Record<ItemKind, string> = {
  exercise: "exercise",
  muscle_group: "muscle group",
  skill: "skill",
  skill_variation: "variation",
  assistance_type: "assistance type",
};

const CATALOGUE: Record<ItemKind, string> = {
  exercise: "exercises",
  muscle_group: "muscle_groups",
  skill: "skills",
  skill_variation: "skill_variations",
  assistance_type: "assistance_types",
};

/**
 * What the count behind an entry actually counts, and whether those are
 * training records at all.
 *
 * A muscle group holds exercises and a skill holds variations. Renaming
 * either changes a grouping label, not the name on anything that was
 * logged — so those two get the noun but not the warning, which belongs
 * where a rename really does relabel history.
 */
const HOLDS: Record<ItemKind, { one: string; many: string; records: boolean }> = {
  exercise: { one: "record", many: "records", records: true },
  muscle_group: { one: "exercise", many: "exercises", records: false },
  skill: { one: "variation", many: "variations", records: false },
  skill_variation: { one: "record", many: "records", records: true },
  assistance_type: { one: "entry", many: "entries", records: true },
};

const PLACEHOLDER: Record<ItemKind, string> = {
  exercise: "EZ bar curl",
  muscle_group: "Abs",
  skill: "Front lever",
  skill_variation: "Tuck front lever",
  assistance_type: "Light band",
};

const num = (value: number | null | undefined) => (value == null ? "" : String(value));

export function ItemEditor({
  kind,
  item,
  records,
  muscleGroups,
  muscleRegions,
  skills,
  defaultParentId = null,
  onDone,
}: Props) {
  const router = useRouter();
  const [busy, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const exercise = kind === "exercise" ? (item as Exercise | null) : null;
  const group = kind === "muscle_group" ? (item as MuscleGroup | null) : null;
  const variation = kind === "skill_variation" ? (item as SkillVariation | null) : null;

  const initial: Draft = {
    name: item?.name ?? "",
    sortOrder: item ? String(item.sort_order) : "",
    muscleGroupId: exercise?.muscle_group_id ?? (kind === "exercise" ? defaultParentId : null),
    unilateral: exercise?.is_unilateral ?? false,
    region: group
      ? (muscleRegions.find((r) => r.groups.includes(group.slug))?.slug ?? "")
      : "",
    skillId: variation?.skill_id ?? (kind === "skill_variation" ? defaultParentId : null),
    difficulty: num(variation?.difficulty),
    minHold: num(variation?.min_hold_seconds),
    noKick: variation?.requires_no_kick ?? false,
    controlledUp: variation?.requires_controlled_ascent ?? false,
    controlledDown: variation?.requires_controlled_descent ?? false,
    criteria: variation?.criteria_notes ?? "",
  };

  const [draft, setDraft] = useState<Draft>(initial);
  const [baseline, setBaseline] = useState<Draft>(initial);
  const [seen, setSeen] = useState<string>(`${kind}:${item?.id ?? "new"}`);

  // A different row was chosen. Take its values, rather than leaving the
  // previous entry's name sitting in the field above a new heading.
  const key = `${kind}:${item?.id ?? "new"}`;
  if (seen !== key) {
    setSeen(key);
    setDraft(initial);
    setBaseline(initial);
    setError(null);
    setConfirmingDelete(false);
  }

  const set = (patch: Partial<Draft>) => {
    setDraft((prev) => ({ ...prev, ...patch }));
    setError(null);
  };

  const dirty = (Object.keys(initial) as (keyof Draft)[]).some((field) =>
    field === "name" ? draft.name.trim() !== baseline.name.trim() : draft[field] !== baseline[field],
  );
  const renaming = Boolean(item) && draft.name.trim() !== baseline.name.trim();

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

  /** A whole number from a field, or null for blank. Undefined is refused. */
  function whole(value: string, label: string, min: number, max: number) {
    const text = value.trim();
    if (text === "") return null;
    const parsed = Number(text);
    if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
      throw new Error(`${label} has to be a whole number between ${min} and ${max}, or left empty.`);
    }
    return parsed;
  }

  function fieldsFor(): Record<string, string | number | boolean | null> {
    switch (kind) {
      case "exercise":
        return { muscle_group_id: draft.muscleGroupId, is_unilateral: draft.unilateral };
      case "skill_variation":
        return {
          skill_id: draft.skillId,
          difficulty: whole(draft.difficulty, "Level", 1, 20),
          min_hold_seconds: whole(draft.minHold, "Hold", 0, 3600),
          requires_no_kick: draft.noKick,
          requires_controlled_ascent: draft.controlledUp,
          requires_controlled_descent: draft.controlledDown,
          criteria_notes: draft.criteria.trim() || null,
        };
      default:
        return {};
    }
  }

  function save() {
    const name = draft.name.trim();
    if (!name) {
      setError("A name is needed.");
      return;
    }
    if (kind === "skill_variation" && draft.skillId === null) {
      setError("A variation belongs to a skill. Choose one.");
      return;
    }

    let fields: Record<string, string | number | boolean | null>;
    let order: number | null;
    try {
      fields = fieldsFor();
      order = whole(draft.sortOrder, "Order", 0, 32767);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      return;
    }

    run(async () => {
      const saved = await write<{ item: { id: number; slug: string } }>({
        action: "save_catalogue_item",
        catalogue: CATALOGUE[kind],
        ...(item ? { id: item.id } : {}),
        name,
        ...(order === null ? {} : { sort_order: order }),
        fields,
      });

      // A muscle group's region lives in a settings list of slugs, so it is
      // written separately — and only once the group has a slug to put there.
      if (kind === "muscle_group" && draft.region !== baseline.region) {
        const slug = saved.item.slug;
        await write({
          action: "save_muscle_regions",
          regions: muscleRegions.map((r) => ({
            slug: r.slug,
            name: r.name,
            groups:
              r.slug === draft.region
                ? [...new Set([...r.groups, slug])]
                : r.groups.filter((g) => g !== slug),
          })),
        });
      }

      setBaseline(draft);
      onDone();
    });
  }

  const active = item ? ("is_active" in item ? item.is_active : true) : true;
  const held = `${records} ${records === 1 ? HOLDS[kind].one : HOLDS[kind].many}`;
  const label = "mt-3 block text-[11px] font-semibold uppercase tracking-wide text-text-faint";
  const field = "mt-1 w-full rounded-[var(--radius)] border border-border bg-surface-2 px-3 py-2 text-sm";

  return (
    <div>
      <SectionTitle aside={item ? undefined : "new"}>
        {item ? item.name : `New ${NOUN[kind]}`}
      </SectionTitle>

      <label htmlFor="item-name" className={`${label} mt-0`}>
        Name
      </label>
      <input
        id="item-name"
        value={draft.name}
        onChange={(event) => set({ name: event.target.value })}
        disabled={busy}
        placeholder={PLACEHOLDER[kind]}
        className={field}
      />
      {renaming && records > 0 && HOLDS[kind].records ? (
        <p className="mt-1 text-[11px] leading-snug" style={{ color: "var(--missed)" }}>
          This relabels {held} already filed here. For a different {NOUN[kind]}, add a new one
          instead.
        </p>
      ) : null}

      {kind === "exercise" ? (
        <>
          <label htmlFor="mg" className={label}>
            Muscle group
          </label>
          <select
            id="mg"
            value={draft.muscleGroupId ?? ""}
            onChange={(event) =>
              set({ muscleGroupId: event.target.value === "" ? null : Number(event.target.value) })
            }
            disabled={busy}
            className={field}
          >
            <option value="">Unfiled</option>
            {muscleGroups
              .filter((g) => g.is_active || g.id === draft.muscleGroupId)
              .map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                  {g.is_active ? "" : " (retired)"}
                </option>
              ))}
          </select>

          <label className="mt-3 flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={draft.unilateral}
              onChange={(event) => set({ unilateral: event.target.checked })}
              disabled={busy}
              className="h-4 w-4"
            />
            One side at a time
          </label>
        </>
      ) : null}

      {kind === "muscle_group" ? (
        <>
          <label htmlFor="region" className={label}>
            Region
          </label>
          <select
            id="region"
            value={draft.region}
            onChange={(event) => set({ region: event.target.value })}
            disabled={busy}
            className={field}
          >
            <option value="">No region</option>
            {muscleRegions.map((r) => (
              <option key={r.slug} value={r.slug}>
                {r.name}
              </option>
            ))}
          </select>
          <p className="mt-1 text-[11px] leading-snug text-text-faint">
            The picker opens on a region. A group in none of them is reachable only under
            &ldquo;All&rdquo;.
          </p>
        </>
      ) : null}

      {kind === "skill_variation" ? (
        <>
          <label htmlFor="skill" className={label}>
            Skill
          </label>
          <select
            id="skill"
            value={draft.skillId ?? ""}
            onChange={(event) =>
              set({ skillId: event.target.value === "" ? null : Number(event.target.value) })
            }
            disabled={busy}
            className={field}
          >
            <option value="">Choose a skill</option>
            {skills
              .filter((s) => s.is_active || s.id === draft.skillId)
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                  {s.is_active ? "" : " (retired)"}
                </option>
              ))}
          </select>

          <div className="mt-3 flex gap-3">
            <div>
              <label htmlFor="level" className={`${label} mt-0`}>
                Level
              </label>
              <input
                id="level"
                type="number"
                inputMode="numeric"
                value={draft.difficulty}
                onChange={(event) => set({ difficulty: event.target.value })}
                disabled={busy}
                placeholder="—"
                className="tnum mt-1 w-20 rounded-[var(--radius)] border border-border bg-surface-2 px-2 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="hold" className={`${label} mt-0`}>
                Hold
              </label>
              <input
                id="hold"
                type="number"
                inputMode="numeric"
                value={draft.minHold}
                onChange={(event) => set({ minHold: event.target.value })}
                disabled={busy}
                placeholder="—"
                className="tnum mt-1 w-20 rounded-[var(--radius)] border border-border bg-surface-2 px-2 py-2 text-sm"
              />
            </div>
          </div>
          <p className="mt-1 text-[11px] leading-snug text-text-faint">
            Level ranks within this skill only, never across skills — leave it empty where the
            variations are not a progression. A hold in seconds is what makes this a hold rather
            than a movement, and the logger times it instead of asking for a rating.
          </p>

          <div className="mt-3 space-y-1.5">
            {(
              [
                ["noKick", "Must not kick up"],
                ["controlledUp", "Controlled ascent"],
                ["controlledDown", "Controlled descent"],
              ] as const
            ).map(([key_, text]) => (
              <label key={key_} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={draft[key_]}
                  onChange={(event) => set({ [key_]: event.target.checked })}
                  disabled={busy}
                  className="h-4 w-4"
                />
                {text}
              </label>
            ))}
          </div>

          <label htmlFor="criteria" className={label}>
            What counts as success
          </label>
          <textarea
            id="criteria"
            value={draft.criteria}
            onChange={(event) => set({ criteria: event.target.value })}
            disabled={busy}
            rows={2}
            placeholder="Chest to the bar, no swing."
            className={field}
          />
        </>
      ) : null}

      <label htmlFor="order" className={label}>
        Order
      </label>
      <input
        id="order"
        type="number"
        inputMode="numeric"
        value={draft.sortOrder}
        onChange={(event) => set({ sortOrder: event.target.value })}
        disabled={busy}
        placeholder="900"
        className="tnum mt-1 w-24 rounded-[var(--radius)] border border-border bg-surface-2 px-2 py-2 text-sm"
      />

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={save}
          disabled={busy || !dirty || !draft.name.trim()}
          className="min-h-[40px] rounded-[var(--radius)] px-4 text-sm font-bold disabled:opacity-40"
          style={{ background: "var(--accent)", color: "var(--accent-text)" }}
        >
          {busy ? "Saving…" : item ? "Save" : `Add ${NOUN[kind]}`}
        </button>
        <button
          type="button"
          onClick={onDone}
          disabled={busy}
          className="min-h-[40px] rounded-[var(--radius)] border border-border px-3 text-sm font-semibold"
        >
          {dirty ? "Discard" : "Close"}
        </button>
      </div>

      {item ? (
        <div className="mt-4 border-t border-border pt-3">
          <p className="text-[11px] leading-snug text-text-dim">
            {records > 0
              ? `${held} ${records === 1 ? "is" : "are"} filed here. Retiring takes it out of the pickers and leaves every one of them named.`
              : "Nothing is filed here, so this can be removed outright."}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await write({
                    action: "set_catalogue_active",
                    catalogue: CATALOGUE[kind],
                    id: item.id,
                    is_active: !active,
                  });
                })
              }
              className="min-h-[36px] rounded-[var(--radius)] border border-border px-3 text-xs font-semibold"
            >
              {active ? "Retire" : "Restore"}
            </button>

            {records === 0 ? (
              confirmingDelete ? (
                <>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      run(async () => {
                        await write({
                          action: "delete_catalogue_item",
                          catalogue: CATALOGUE[kind],
                          id: item.id,
                        });
                        onDone();
                      })
                    }
                    className="min-h-[36px] rounded-[var(--radius)] px-3 text-xs font-bold"
                    style={{ background: "var(--missed)", color: "var(--surface)" }}
                  >
                    Delete for good
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmingDelete(false)}
                    className="min-h-[36px] rounded-[var(--radius)] border border-border px-3 text-xs font-semibold text-text-dim"
                  >
                    Keep
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmingDelete(true)}
                  className="min-h-[36px] rounded-[var(--radius)] border border-dashed border-border px-3 text-xs font-semibold text-text-dim"
                >
                  Delete
                </button>
              )
            ) : null}
          </div>
        </div>
      ) : null}

      {error ? (
        <p className="mt-3 text-sm leading-snug" style={{ color: "var(--missed)" }}>
          {error}
        </p>
      ) : null}
    </div>
  );
}
