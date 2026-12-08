import type { Aquarium } from '../types/models';

export const MIN_ALLOWED_TEMP_C = -10;
export const MAX_ALLOWED_TEMP_C = 60;

export interface TempRangeStatus {
  outOfRange: boolean;
  direction: 'low' | 'high' | null;
  min: number | null;
  max: number | null;
}

function toFiniteNumber(val: number | null | undefined): number | null {
  if (typeof val !== 'number' || !Number.isFinite(val)) return null;
  return Math.round(val * 10) / 10;
}

function formatTempNumber(val: number): string {
  const rounded = Math.round(val * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

/**
 * Evaluates a measured water temperature (°C) against an aquarium's optional
 * safe temperature bounds (`temp_min_c` .. `temp_max_c`).
 */
export function evaluateTemperatureRange(
  tempC: number | null | undefined,
  aquarium?: Pick<Aquarium, 'temp_min_c' | 'temp_max_c'> | null
): TempRangeStatus {
  const min = toFiniteNumber(aquarium?.temp_min_c);
  const max = toFiniteNumber(aquarium?.temp_max_c);
  const measured = toFiniteNumber(tempC);

  if (measured === null) {
    return { outOfRange: false, direction: null, min, max };
  }

  if (min !== null && measured < min) {
    return { outOfRange: true, direction: 'low', min, max };
  }

  if (max !== null && measured > max) {
    return { outOfRange: true, direction: 'high', min, max };
  }

  return { outOfRange: false, direction: null, min, max };
}

/**
 * Formats an aquarium's optional safe temperature bounds into a concise Hebrew label:
 * - Both min & max: `24°C–26°C`
 * - Min only: `מינימום 22°C`
 * - Max only: `מקסימום 28°C`
 * - Neither: `''`
 */
export function formatTempRangeLabel(
  min?: number | null,
  max?: number | null
): string {
  const cleanMin = toFiniteNumber(min);
  const cleanMax = toFiniteNumber(max);

  if (cleanMin !== null && cleanMax !== null) {
    return `${formatTempNumber(cleanMin)}°C–${formatTempNumber(cleanMax)}°C`;
  }
  if (cleanMin !== null) {
    return `מינימום ${formatTempNumber(cleanMin)}°C`;
  }
  if (cleanMax !== null) {
    return `מקסימום ${formatTempNumber(cleanMax)}°C`;
  }
  return '';
}
