"use client";

import { WeeklyBars } from "@/components/progress/WeeklyBars";
import { SectionTitle, mgColour } from "@/components/ui";
import type { ProgressData } from "@/lib/queries";
import type { MuscleGroup, MuscleRegion } from "@/lib/types";

/**
 * Every muscle group, one at a time.
 *
 * The region charts above sum a region's muscles into one bar, which is the
 * right shape for "how much back work" and the wrong one for "which back
 * work". A region holding mid-back, lats and triceps draws a healthy bar
 * while triceps sits at nothing for a month — which is exactly how direct
 * triceps work went missing and was noticed by a reader rather than by the
 * screen.
 *
 * So: one small multiple per group, its own hue, and beside the title how
 * long since it was last trained. No stacking and no legend, for the reason
 * WeeklyBars already gives — adjacent segments in two hues fail for a
 * deutan reader, and one chart per entity removes the problem rather than
 * mitigating it.
 *
 * Nothing here says a group is neglected. A week at nothing is a fact; what
 * it means depends on what was deferred and why, and that reading belongs
 * on Coach beside the notes.
 */

const WEEK_MS = 7 * 86400000;

export function MuscleGroupTrack({
  data,
  regions,
  muscleGroups,
}: {
  data: ProgressData;
  regions: MuscleRegion[];
  muscleGroups: MuscleGroup[];
}) {
  const weeks = data.setsByGroup;
  if (weeks.length === 0) return null;

  const lastWeek = weeks[weeks.length - 1]?.week;

  // Region order, so the groups read in the order the pickers offer them,
  // then anything no region claims.
  const claimed = regions.flatMap((r) => r.groups);
  const ordered = [
    ...claimed,
    ...muscleGroups.map((g) => g.slug).filter((slug) => !claimed.includes(slug)),
  ];

  const tracked = ordered
    .map((slug) => {
      const group = muscleGroups.find((g) => g.slug === slug);
      if (!group) return null;

      const bars = weeks.map((w) => ({ week: w.week, value: w.groups[slug] ?? 0 }));
      const total = bars.reduce((t, b) => t + b.value, 0);

      // The most recent week holding anything. Null means not in this
      // window at all, which is not the same as never.
      const last = [...bars].reverse().find((b) => b.value > 0)?.week ?? null;
      const weeksSince =
        last && lastWeek
          ? Math.round((Date.parse(lastWeek) - Date.parse(last)) / WEEK_MS)
          : null;

      return { group, bars, total, weeksSince };
    })
    .filter((row): row is NonNullable<typeof row> => row !== null)
    // A group never worked in the window has no trajectory to draw. It is
    // named underneath instead, where its absence is the whole of what
    // there is to say.
    .filter((row) => row.total > 0);

  const untouched = ordered
    .map((slug) => muscleGroups.find((g) => g.slug === slug))
    .filter((g): g is MuscleGroup => Boolean(g))
    .filter((g) => !tracked.some((t) => t.group.slug === g.slug));

  if (tracked.length === 0 && untouched.length === 0) return null;

  return (
    <div className="mt-4 border-t border-border pt-3">
      <SectionTitle aside="direct sets, logged only">Each muscle group</SectionTitle>

      <div className="grid grid-cols-1 gap-4 min-[640px]:grid-cols-2">
        {tracked.map(({ group, bars, weeksSince }) => (
          <div key={group.slug}>
            <WeeklyBars
              title={group.name}
              hue={mgColour(group.slug)}
              bars={bars}
              unit="sets"
              empty={`No direct ${group.name.toLowerCase()} sets in this window.`}
            />
            <p className="mt-0.5 text-[11px] text-text-faint">
              {weeksSince === null
                ? "Not worked in this window."
                : weeksSince === 0
                  ? "Worked in the most recent week."
                  : `Last worked ${weeksSince} week${weeksSince === 1 ? "" : "s"} ago.`}
            </p>
          </div>
        ))}
      </div>

      {untouched.length > 0 ? (
        <p className="mt-3 text-[11px] leading-snug text-text-dim">
          <span className="font-semibold">No direct sets in this window:</span>{" "}
          {untouched.map((g) => g.name).join(" · ")}.
          <span className="text-text-faint">
            {" "}
            An absence here is an absence of records, and whether it was deliberate is not
            something this screen can see.
          </span>
        </p>
      ) : null}
    </div>
  );
}
