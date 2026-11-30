"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { write } from "@/lib/write";
import { SectionTitle } from "@/components/ui";
import type { Exercise, MuscleGroup, MuscleRegion } from "@/lib/types";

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

type Draft = {
  name: string;
  sortOrder: string;
  muscleGroupId: number | null;
  unilateral: boolean;
  /** For a muscle group: the region slug it sits in, or "" for none. */
  region: string;
};

type Props = {
  kind: "exercise" | "muscle_group";
  /** Null when adding. */
  item: Exercise | MuscleGroup | null;
  records: number;
  muscleGroups: MuscleGroup[];
  muscleRegions: MuscleRegion[];
  /** Preselected group when adding an exercise from inside one. */
  defaultMuscleGroupId?: number | null;
  onDone: () => void;
};

const NOUN = { exercise: "exercise", muscle_group: "muscle group" } as const;
const CATALOGUE = { exercise: "exercises", muscle_group: "muscle_groups" } as const;

export function ItemEditor({
  kind,
  item,
  records,
  muscleGroups,
  muscleRegions,
  defaultMuscleGroupId = null,
  onDone,
}: Props) {
  const router = useRouter();
  const [busy, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const exercise = kind === "exercise" ? (item as Exercise | null) : null;
  const group = kind === "muscle_group" ? (item as MuscleGroup | null) : null;

  const initial: Draft = {
    name: item?.name ?? "",
    sortOrder: item ? String(item.sort_order) : "",
    muscleGroupId: exercise?.muscle_group_id ?? defaultMuscleGroupId,
    unilateral: exercise?.is_unilateral ?? false,
    region: group
      ? (muscleRegions.find((r) => r.groups.includes(group.slug))?.slug ?? "")
      : "",
  };

  const [draft, setDraft] = useState<Draft>(initial);
  const [baseline, setBaseline] = useState<Draft>(initial);
  const [seen, setSeen] = useState(item?.id ?? null);

  // A different row was chosen. Take its values, rather than leaving the
  // previous entry's name sitting in the field above a new heading.
  const id = item?.id ?? null;
  if (seen !== id) {
    setSeen(id);
    setDraft(initial);
    setBaseline(initial);
    setError(null);
    setConfirmingDelete(false);
  }

  const set = (patch: Partial<Draft>) => {
    setDraft((prev) => ({ ...prev, ...patch }));
    setError(null);
  };

  const dirty =
    draft.name.trim() !== baseline.name.trim() ||
    draft.sortOrder !== baseline.sortOrder ||
    draft.muscleGroupId !== baseline.muscleGroupId ||
    draft.unilateral !== baseline.unilateral ||
    draft.region !== baseline.region;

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

  function save() {
    const name = draft.name.trim();
    if (!name) {
      setError("A name is needed.");
      return;
    }
    const order = draft.sortOrder.trim();
    if (order !== "" && !Number.isFinite(Number(order))) {
      setError("Order has to be a number, or left empty.");
      return;
    }

    run(async () => {
      const saved = await write<{ item: { id: number; slug: string } }>({
        action: "save_catalogue_item",
        catalogue: CATALOGUE[kind],
        ...(item ? { id: item.id } : {}),
        name,
        ...(order === "" ? {} : { sort_order: Number(order) }),
        fields:
          kind === "exercise"
            ? { muscle_group_id: draft.muscleGroupId, is_unilateral: draft.unilateral }
            : {},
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

  return (
    <div>
      <SectionTitle aside={item ? undefined : "new"}>
        {item ? item.name : `New ${NOUN[kind]}`}
      </SectionTitle>

      <label className="block text-[11px] font-semibold uppercase tracking-wide text-text-faint">
        Name
      </label>
      <input
        value={draft.name}
        onChange={(event) => set({ name: event.target.value })}
        disabled={busy}
        placeholder={kind === "exercise" ? "EZ bar curl" : "Abs"}
        className="mt-1 w-full rounded-[var(--radius)] border border-border bg-surface-2 px-3 py-2 text-sm"
      />
      {renaming && records > 0 ? (
        <p className="mt-1 text-[11px] leading-snug" style={{ color: "var(--missed)" }}>
          This relabels {records} record{records === 1 ? "" : "s"} already filed here. For a
          different {NOUN[kind]}, add a new one instead.
        </p>
      ) : null}

      {kind === "exercise" ? (
        <>
          <label
            htmlFor="mg"
            className="mt-3 block text-[11px] font-semibold uppercase tracking-wide text-text-faint"
          >
            Muscle group
          </label>
          <select
            id="mg"
            value={draft.muscleGroupId ?? ""}
            onChange={(event) =>
              set({ muscleGroupId: event.target.value === "" ? null : Number(event.target.value) })
            }
            disabled={busy}
            className="mt-1 w-full rounded-[var(--radius)] border border-border bg-surface-2 px-2 py-2 text-sm"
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
      ) : (
        <>
          <label
            htmlFor="region"
            className="mt-3 block text-[11px] font-semibold uppercase tracking-wide text-text-faint"
          >
            Region
          </label>
          <select
            id="region"
            value={draft.region}
            onChange={(event) => set({ region: event.target.value })}
            disabled={busy}
            className="mt-1 w-full rounded-[var(--radius)] border border-border bg-surface-2 px-2 py-2 text-sm"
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
      )}

      <label
        htmlFor="order"
        className="mt-3 block text-[11px] font-semibold uppercase tracking-wide text-text-faint"
      >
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
              ? `${records} record${records === 1 ? "" : "s"} are filed here. Retiring takes it out of the pickers and leaves every one of them named.`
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
