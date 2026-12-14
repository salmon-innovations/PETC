import { describe, expect, it } from "vitest";
import { evaluateEmission, gasLimitsForVehicle } from "./emissionLimits";

const flags = { turbo: "NON_TURBO", aspiration: "N_ASPIRATED", condition: "CONVENTIONAL" } as const;

describe("gasLimitsForVehicle", () => {
  it.each([
    [2007, 4.5, 6000],
    [2008, 3.5, 4500],
    [2017, 2.5, 1000],
  ])("uses the posted motorcycle limits for %i", (yearModel, co_pct, hc_ppm) => {
    expect(gasLimitsForVehicle({ vehicleType: "MOTORCYCLE", yearModel })).toEqual({ co_pct, hc_ppm });
  });

  it("keeps the four-wheel GAS limit unchanged", () => {
    expect(gasLimitsForVehicle({ vehicleType: "CAR", yearModel: 2021 })).toEqual({ co_pct: 3.5, hc_ppm: 600 });
  });

  it("does not fail a 2008 motorcycle at the four-wheel HC limit", () => {
    expect(evaluateEmission("GAS", { co_pct: 1, hc_ppm: 737 }, flags, {
      vehicleType: "MOTORCYCLE", yearModel: 2008,
    }).pass).toBe(true);
  });
});
