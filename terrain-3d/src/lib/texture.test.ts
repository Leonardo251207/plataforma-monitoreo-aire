import { describe, expect, it } from "vitest";
import { createNoiseField } from "./texture";

describe("createNoiseField", () => {
  it("es determinista para la misma semilla y varía con semillas distintas", () => {
    const a = createNoiseField(32, 123);
    const b = createNoiseField(32, 123);
    const c = createNoiseField(32, 456);

    expect(Array.from(a)).toEqual(Array.from(b));
    expect(Array.from(a)).not.toEqual(Array.from(c));
  });

  it("produce exactamente size*size valores en el rango [0, 1]", () => {
    const size = 24;
    const field = createNoiseField(size, 42);

    expect(field.length).toBe(size * size);
    for (const v of field) {
      expect(Number.isFinite(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });
});
