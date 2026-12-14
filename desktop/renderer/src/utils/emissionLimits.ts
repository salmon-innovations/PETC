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

const FOUR_WHEEL_GAS_LIMITS: GasLimits = { co_pct: 3.5, hc_ppm: 600 };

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
  if (!isMotorcycle) return FOUR_WHEEL_GAS_LIMITS;

  const year = context.yearModel ?? 0;
  if (year >= 2017) return { co_pct: 2.5, hc_ppm: 1000 };
  if (year >= 2008) return { co_pct: 3.5, hc_ppm: 4500 };
  return { co_pct: 4.5, hc_ppm: 6000 };
}

const DIESEL_LIMITS = {
  opacity_pct: 65,
  k_value: 2.5,
};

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
    if (typeof opacity === "number" && opacity > DIESEL_LIMITS.opacity_pct) {
      reasons.push(`Opacity ${opacity}% exceeds ${DIESEL_LIMITS.opacity_pct}%`);
    }
    if (typeof kValue === "number" && kValue > DIESEL_LIMITS.k_value) {
      reasons.push(`K ${kValue} exceeds ${DIESEL_LIMITS.k_value}`);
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
