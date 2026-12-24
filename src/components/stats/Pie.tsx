import type { Slice } from "../../core";
import { formatDuration } from "../../util";

const CENTER = 50;
const RADIUS = 48;

/** CSS colour of a slice. */
export const colorOf = (color: number) =>
  color < 0 ? "var(--chart-rest)" : `var(--chart-${color + 1})`;

const point = (share: number) => {
  const angle = share * 2 * Math.PI;
  return `${CENTER + RADIUS * Math.sin(angle)} ${CENTER - RADIUS * Math.cos(angle)}`;
};

/** Pie chart. The list below it is its legend, with the same colours. */
export function Pie({
  slices,
  selected,
  onSelect,
}: {
  slices: Slice[];
  selected: number | null;
  onSelect: (index: number | null) => void;
}) {
  const total = slices.reduce((sum, s) => sum + s.ms, 0);
  let at = 0;
  return (
    <svg
      viewBox="0 0 100 100"
      className="chart mx-auto my-2 w-1/2 max-w-xs"
      role="group"
      aria-label="Share of each project"
    >
      {slices.map((slice, i) => {
        const share = slice.ms / total;
        const from = at;
        at += share;
        const name = `${slice.name}: ${formatDuration(slice.ms)}, ${Math.round(share * 100)}%`;
        const props = {
          fill: colorOf(slice.color),
          stroke: "var(--chart-surface)",
          strokeWidth: slices.length > 1 ? 1 : 0,
          strokeLinejoin: "round" as const,
          opacity: selected === null || selected === i ? 1 : 0.4,
          onClick: () => onSelect(selected === i ? null : i),
        };
        return share > 0.9999 ? (
          <circle key={i} cx={CENTER} cy={CENTER} r={RADIUS} {...props}>
            <title>{name}</title>
          </circle>
        ) : (
          <path
            key={i}
            d={`M${CENTER} ${CENTER}L${point(from)}A${RADIUS} ${RADIUS} 0 ${share > 0.5 ? 1 : 0} 1 ${point(at)}Z`}
            {...props}
          >
            <title>{name}</title>
          </path>
        );
      })}
    </svg>
  );
}
