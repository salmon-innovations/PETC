import type { FuelType } from "../types";

export interface EmissionVerdict {
  pass: boolean;
  label: "PASS" | "FAIL";
  reasons: string[];
}

export interface EngineFlags {
  turbo: "TURBO" | "NON_TURBO";
  aspiration: "ELEVATION" | "N_ASPIRATED";
  condition: "REBUILT" | "CONVENTIONAL";
}

type GasLimits = { co_pct: number; hc_ppm: number };

export interface GasVehicleContext {
  vehicleType?: string | null;
  dotrVehicleGroup?: string | null;
  yearModel?: number | null;
}

/**
 * Applies the posted GAS MOTOR table.  The printed "2008 - 2017" and
 * "2017 - onwards" rows overlap, so 2017 is treated as the newer band.
 */
export function gasLimitsForVehicle(context: GasVehicleContext = {}): GasLimits {
  const isMotorcycle = context.vehicleType?.toUpperCase() === "MOTORCYCLE"
    || context.dotrVehicleGroup?.toUpperCase() === "MOTORCYCLE";
  const year = context.yearModel ?? 0;
  if (isMotorcycle) {
    if (year >= 2017) return { co_pct: 2.5, hc_ppm: 1000 };
    if (year >= 2008) return { co_pct: 3.5, hc_ppm: 4500 };
    return { co_pct: 4.5, hc_ppm: 6000 };
  }

  if (year >= 2017) return { co_pct: 0.25, hc_ppm: 100 };
  if (year >= 2008) return { co_pct: 0.5, hc_ppm: 250 };
  return { co_pct: 3.5, hc_ppm: 600 };
}

const DIESEL_OPACITY_LIMIT = 65;

/**
 * Applies the posted DIESEL table.  Its 2017 boundary is treated as the
 * newest band, matching the diesel station limit card.
 */
export function dieselKLimitForYear(yearModel?: number | null): number {
  const year = yearModel ?? 0;
  if (year >= 2017) return 1.0;
  if (year >= 2008) return 2.0;
  return 2.5;
}

export function evaluateEmission(
  fuelType: FuelType,
  readings: Record<string, number | null | undefined>,
  _flags: EngineFlags,
  vehicleContext?: GasVehicleContext,
): EmissionVerdict {
  const reasons: string[] = [];

  if (fuelType === "DIESEL") {
    const opacity = readings.opacity_pct;
    const kValue = readings.k_value;
    const kLimit = dieselKLimitForYear(vehicleContext?.yearModel);
    if (typeof opacity === "number" && opacity > DIESEL_OPACITY_LIMIT) {
      reasons.push(`Opacity ${opacity}% exceeds ${DIESEL_OPACITY_LIMIT}%`);
    }
    if (typeof kValue === "number" && kValue > kLimit) {
      reasons.push(`K ${kValue} exceeds ${kLimit}`);
    }
  } else {
    const limits = fuelType === "MOTORCYCLE"
      ? gasLimitsForVehicle({ ...vehicleContext, vehicleType: "MOTORCYCLE" })
      : gasLimitsForVehicle(vehicleContext);
    const co = readings.co_pct;
    const hc = readings.hc_ppm;
    if (typeof co === "number" && co > limits.co_pct) {
      reasons.push(`CO ${co}% exceeds ${limits.co_pct}%`);
    }
    if (typeof hc === "number" && hc > limits.hc_ppm) {
      reasons.push(`HC ${hc} ppm exceeds ${limits.hc_ppm} ppm`);
    }
  }

  return {
    pass: reasons.length === 0,
    label: reasons.length === 0 ? "PASS" : "FAIL",
    reasons,
  };
}
