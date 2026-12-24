import { describe, expect, test } from "vitest";
import { HOUR } from "./helpers";
import { simulate, type Options } from "./network";

/** `RUNS=200 npx vitest run test/network.test.ts` takes longer and checks more. */
const RUNS = Number(process.env.RUNS ?? 20);

const cases: [string, Options][] = [
  ["nothing is lost", { loss: 0 }],
  ["1 in 10 deliveries is lost", { loss: 0.1 }],
  ["3 in 10 deliveries are lost", { loss: 0.3 }],
  ["clocks differ by up to an hour", { loss: 0.1, clocks: HOUR }],
  ["one device never opens the app again", { loss: 0.1, oneLeaves: true }],
  ["only two devices", { devices: 2, loss: 0.2 }],
  ["eight devices", { devices: 8, edits: 100, loss: 0.2 }],
];

describe("all devices end up the same after the next update", () => {
  test.each(cases)(
    "%s",
    (name, options) => {
      const total: Record<string, number> = {};
      for (let seed = 1; seed <= RUNS; seed++) {
        const result = simulate(seed, options);
        expect(result.same, `seed ${seed}`).toBe(true);
        expect(result.restarted, `seed ${seed}`).toBe(true);
        for (const [k, v] of Object.entries(result))
          total[k] = (total[k] ?? 0) + Number(v);
      }
      if (process.env.RUNS)
        console.log(
          name,
          Object.entries(total)
            .map(([k, v]) => `${k} ${(v / RUNS).toFixed(2)}`)
            .join(", "),
        );
    },
    600_000,
  );
});
