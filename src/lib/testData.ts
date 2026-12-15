// Test fixture: default data plus the habits and reminders that were built in
// before new accounts started empty, which many tests are written against.
import { DEFAULT_HABITS, DEFAULT_REMINDERS, defaultData } from './defaults'
import type { AppData } from './types'

export function withBuiltIns(): AppData {
  return { ...defaultData(), habits: structuredClone(DEFAULT_HABITS), reminders: structuredClone(DEFAULT_REMINDERS) }
}
