// Display helpers. Data is stored in km / metres / kg; these convert for the
// Units setting and format numbers for the screen.
import { formatDuration } from './dates'
import type { Settings } from './types'

const KM_PER_MI = 1.609344
const KG_PER_LB = 0.45359237

const trim = (n: number, digits: number) => {
  const s = n.toFixed(digits)
  return s.includes('.') ? s.replace(/\.?0+$/, '') : s
}

export function distance(km: number, s: Pick<Settings, 'distanceUnit'>, digits = 2): string {
  return s.distanceUnit === 'mi' ? `${trim(km / KM_PER_MI, digits)} mi` : `${trim(km, digits)} km`
}

export function distanceValue(km: number, s: Pick<Settings, 'distanceUnit'>): number {
  return s.distanceUnit === 'mi' ? km / KM_PER_MI : km
}

export function distanceToKm(value: number, s: Pick<Settings, 'distanceUnit'>): number {
  return s.distanceUnit === 'mi' ? value * KM_PER_MI : value
}

export function weight(kg: number | null, s: Pick<Settings, 'weightUnit'>): string {
  if (kg == null) return '–'
  return s.weightUnit === 'lb' ? `${trim(kg / KG_PER_LB, 1)} lb` : `${trim(kg, 2)} kg`
}

export function weightValue(kg: number | null, s: Pick<Settings, 'weightUnit'>): number | null {
  if (kg == null) return null
  return s.weightUnit === 'lb' ? Math.round((kg / KG_PER_LB) * 10) / 10 : kg
}

export function weightToKg(value: number | null, s: Pick<Settings, 'weightUnit'>): number | null {
  if (value == null || !Number.isFinite(value)) return null
  return s.weightUnit === 'lb' ? Math.round(value * KG_PER_LB * 100) / 100 : value
}

// Pace in seconds per km -> "5:24 /km" (or per mile).
export function pace(secPerKm: number | null, s: Pick<Settings, 'distanceUnit'>): string {
  if (secPerKm == null || !Number.isFinite(secPerKm)) return '–'
  const perUnit = s.distanceUnit === 'mi' ? secPerKm * KM_PER_MI : secPerKm
  return `${formatDuration(perUnit)} /${s.distanceUnit}`
}

export function water(ml: number): string {
  return ml >= 1000 ? `${trim(ml / 1000, 2)} L` : `${ml} ml`
}

export function minutes(total: number): string {
  const h = Math.floor(total / 60)
  const m = Math.round(total % 60)
  return h ? `${h} h ${m} min` : `${m} min`
}
