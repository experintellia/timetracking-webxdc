import { levels } from "../core";
import { useStore } from "../store";

/**
 * CSS colours of the project that a label belongs to: `mark` for bars and
 * symbols, `area` for a background with white text on it.
 */
export function useProjectColor() {
  const colors = useStore((s) => s.colors);
  return (label: string) => {
    const color = colors.get(levels(label)[0]);
    return color === undefined
      ? { mark: "var(--chart-rest)", area: "var(--area-rest)" }
      : {
          mark: `var(--chart-${color + 1})`,
          area: `var(--area-${color + 1})`,
        };
  };
}
