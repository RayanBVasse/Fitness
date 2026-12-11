import { mgColour } from "@/components/ui";
import { weekdayName } from "@/lib/time";
import { UNASSIGNED, type HistoryDay, type Lane } from "@/lib/historyLanes";
import type { MuscleRegion } from "@/lib/types";

/**
 * A month as a stack of lanes on one axis of days.
 *
 * Reading across a lane says how one thing moved. Reading *down* a column
 * says what else was true that day, which is the question the page exists
 * for and the one a single chart cannot answer: load and a reported scale
 * have no common axis, and putting them on one would mean either two
 * y-scales or numbers nobody can read off. So every lane is its own chart
 * with its own maximum, and they share nothing but the days.
 *
 * Lines, not columns, because between two consecutive recorded days there is
 * no third day to misrepresent. Across days that hold no record there is, so
 * the line stops: a stroke spanning a gap would state a value for a day that
 * has none. A day recorded as rest is not such a gap -- no iron moved, which
 * is a zero and is drawn as one.
 *
 * The hatched band marks days with no record at all, and runs through every
 * lane at once, because the absence is of the day rather than of a series.
 * The current month keeps its full width, so its remainder stands hatched
 * too -- the same mark, since a day not yet lived holds no record either,
 * but named as what it is when hovered rather than as a day that was missed.
 *
 * Names and figures are HTML beside the plot rather than text inside it: the
 * SVG scales with the column, and text inside it would scale too, which on a
 * phone leaves the labels at a size nobody can read. That costs the plot its
 * aspect ratio -- its height is fixed in pixels so each lane lines up with
 * its name at every width, and the days stretch to fill what is left. Only
 * the point markers notice, going slightly oval on a narrow screen.
 *
 * A day owns a band rather than a point on the edge, so its reading sits
 * under its own cell in the strip above and under its own number on the axis
 * below. Reading a column off the page only works if the column is straight.
 *
 * Nothing here says a heavy day caused the fatigue beneath it. The alignment
 * puts them where they can be compared; the reading is the athlete's.
 */

const LANE_H = 40;
const PLOT_H = 30;
const VIEW_W = 520;

/**
 * Where the plot starts: the names column plus its gap.
 *
 * The strip of days is rendered outside this component but has to begin at
 * the same place, or the two say different things about the same day. It is
 * a custom property rather than a number because a phone cannot spare 102px
 * of a 31-day month -- HistoryList sets it narrower there -- and because one
 * declaration beats two that happen to agree today.
 */
export const LANE_GUTTER = "var(--lane-gutter, 102px)";

/** The names column itself, inside that gutter, less the 8px gap. */
const LANE_NAMES = `calc(${LANE_GUTTER} - 8px)`;

/** Each lane in its own hue, as the rest of the app colours the same things. */
function hueFor(key: string, regions: MuscleRegion[]): string {
  if (key === "snatch") return "var(--ws-snatch, var(--accent))";
  if (key === "fatigue") return "var(--caught)";
  if (key === "soreness") return "var(--missed)";
  if (key === "perceived_strength") return "var(--stood)";
  if (key.startsWith("region:")) {
    const slug = key.slice(7);
    if (slug === UNASSIGNED) return "var(--text-faint)";
    // A region's hue is its first muscle's, so a legs lane reads in the same
    // green the legs read in everywhere else.
    return mgColour(regions.find((r) => r.slug === slug)?.groups[0] ?? null);
  }
  return "var(--text-dim)";
}

const round = (n: number) => Math.round(n * 10) / 10;

function figure(value: number, unit: string): string {
  if (unit === "/10") return `${round(value)}/10`;
  return `${Math.round(value).toLocaleString("en-GB")} kg`;
}

export function MonthLanes({
  lanes,
  days,
  label,
  regions,
  today,
}: {
  lanes: Lane[];
  days: HistoryDay[];
  label: string;
  regions: MuscleRegion[];
  /** Today in London, so days still to come are not called missed. */
  today?: string;
}) {
  if (days.length === 0 || lanes.length === 0) return null;

  // One band per day, the reading at its centre -- the same geometry the
  // strip of day cells above uses, so the two line up column for column.
  const band = VIEW_W / days.length;
  const x = (index: number) => (index + 0.5) * band;
  /** The same position as a fraction, for the HTML day axis beneath. */
  const atPercent = (index: number) => `${(x(index) / VIEW_W) * 100}%`;
  const height = lanes.length * LANE_H;

  // Runs of days holding no record at all. One band through every lane: the
  // absence belongs to the day, not to any one series.
  const gaps: { from: number; to: number }[] = [];
  for (let i = 0; i < days.length; i += 1) {
    if (days[i].state !== "none") continue;
    const last = gaps[gaps.length - 1];
    if (last && last.to === i - 1) last.to = i;
    else gaps.push({ from: i, to: i });
  }

  // Every fifth day, plus the first and last. The last is dropped when it
  // would sit on top of the one before it, which is what a 31-day month does
  // to the 30th.
  const ticks = days
    .map((day, index) => ({ day, index, n: Number(day.date.slice(8)) }))
    .filter(({ n, index }) => n === 1 || n % 5 === 0 || index === days.length - 1)
    .filter(({ index }, i, all) => i === 0 || index - all[i - 1].index > 1);

  return (
    <div>
      <div className="flex items-stretch gap-2">
        <div className="shrink-0" style={{ width: LANE_NAMES }}>
          {lanes.map((lane) => (
            <div key={lane.key} className="flex h-10 flex-col justify-center">
              <span className="text-[11px] font-semibold leading-tight">{lane.label}</span>
              <span className="tnum text-[9px] leading-tight text-text-faint">
                {lane.empty ? "none this month" : `0\u2013${figure(lane.max, lane.unit)}`}
              </span>
            </div>
          ))}
        </div>

        <svg
          viewBox={`0 0 ${VIEW_W} ${height}`}
          height={height}
          preserveAspectRatio="none"
          className="min-w-0 flex-1"
          role="img"
          aria-label={`${label}: ${lanes.map((l) => l.label).join(", ")} by day. The figures are in the session list below.`}
        >
          <defs>
            <pattern
              id="lane-gap"
              width="6"
              height="6"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(45)"
            >
              <line x1="0" y1="0" x2="0" y2="6" stroke="var(--text-faint)" strokeWidth="1" opacity="0.3" />
            </pattern>
          </defs>

          {gaps.map(({ from, to }) => (
            <rect
              key={from}
              x={from * band}
              y={0}
              width={(to - from + 1) * band}
              height={height}
              fill="url(#lane-gap)"
            >
              <title>
                {today !== undefined && days[from].date > today
                  ? `${to - from + 1} day${to === from ? "" : "s"} still to come`
                  : from === to
                    ? `${weekdayName(days[from].date)} ${Number(days[from].date.slice(8))} \u2014 no record`
                    : `${to - from + 1} days with no record`}
              </title>
            </rect>
          ))}

          {lanes.map((lane, row) => {
            const baseline = row * LANE_H + LANE_H - 6;
            const hue = hueFor(lane.key, regions);
            const y = (value: number) => baseline - (value / lane.max) * PLOT_H;

            // Segments of consecutive recorded days. A null ends the run
            // rather than being skipped over, which is the difference between
            // a broken line and a straight one through a day nobody logged.
            const runs: { index: number; value: number }[][] = [];
            let run: { index: number; value: number }[] = [];
            lane.points.forEach((point, index) => {
              if (point.value === null) {
                if (run.length > 0) runs.push(run);
                run = [];
              } else run.push({ index, value: point.value });
            });
            if (run.length > 0) runs.push(run);

            return (
              <g key={lane.key}>
                <line
                  x1={0}
                  y1={baseline}
                  x2={VIEW_W}
                  y2={baseline}
                  stroke="var(--border)"
                  strokeWidth="1"
                />
                {runs
                  .filter((segment) => segment.length > 1)
                  .map((segment) => (
                    <polyline
                      key={segment[0].index}
                      fill="none"
                      stroke={hue}
                      strokeWidth="1.6"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      points={segment.map((p) => `${x(p.index)},${y(p.value)}`).join(" ")}
                    />
                  ))}
                {lane.points.map((point, index) =>
                  point.value === null ? null : (
                    <circle
                      key={point.date}
                      cx={x(index)}
                      cy={y(point.value)}
                      r={point.value === 0 ? 1.3 : 2.2}
                      // A hollow dot is a figure that is a floor rather than
                      // a total: rows on the day carried no load or count.
                      fill={point.partial ? "var(--surface)" : hue}
                      stroke={point.partial ? hue : "none"}
                      strokeWidth={point.partial ? 1.4 : 0}
                    >
                      <title>
                        {`${weekdayName(point.date)} ${Number(point.date.slice(8))} \u00b7 ${lane.label}: ` +
                          `${figure(point.value, lane.unit)}` +
                          `${point.partial ? " at least \u2014 some rows carried no figure" : ""}`}
                      </title>
                    </circle>
                  ),
                )}
              </g>
            );
          })}
        </svg>
      </div>

      {/* The day axis, in HTML for the same reason the names are. */}
      <div className="relative h-3" style={{ marginLeft: LANE_GUTTER }}>
        {ticks.map(({ day, index, n }) => (
          <span
            key={day.date}
            className="tnum absolute -translate-x-1/2 text-[9px] leading-none text-text-faint"
            style={{ left: atPercent(index) }}
          >
            {n}
          </span>
        ))}
      </div>
    </div>
  );
}
