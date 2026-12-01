// All distances are stored in meters. Units only matter at the edges (forms and display).
export type Unit = "km" | "mi";

export const UNITS: Unit[] = ["km", "mi"];

const METERS_PER: Record<Unit, number> = { km: 1000, mi: 1609.344 };

export function toMeters(value: number, unit: Unit): number {
  return value * METERS_PER[unit];
}

export function fromMeters(meters: number, unit: Unit): number {
  return meters / METERS_PER[unit];
}

/** Elevation goes with the distance unit: metres for km, feet for miles. */
const ELEVATION_PER: Record<Unit, { label: string; meters: number }> = { km: { label: "m", meters: 1 }, mi: { label: "ft", meters: 0.3048 } };

export const elevationUnit = (unit: Unit) => ELEVATION_PER[unit].label;

export function elevationToMeters(value: number, unit: Unit): number {
  return value * ELEVATION_PER[unit].meters;
}

export function elevationFromMeters(meters: number, unit: Unit): number {
  return meters / ELEVATION_PER[unit].meters;
}

export function formatElevation(meters: number, unit: Unit): string {
  return `${Math.round(elevationFromMeters(meters, unit)).toLocaleString()} ${elevationUnit(unit)}`;
}

export function formatDistance(meters: number, unit: Unit, digits = 1): string {
  const v = fromMeters(meters, unit);
  return `${v.toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits })} ${unit}`;
}
