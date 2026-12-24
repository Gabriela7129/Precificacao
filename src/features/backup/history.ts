import { timestamp } from './archive'

const key = 'laeti.backup.v1'
export type Entry = { readTime: string; at: number; checked: boolean }
export function history(): Entry[] {
  try {
    const entries = JSON.parse(localStorage.getItem(key) ?? '[]')
    return entries.filter((e: Entry) => timestamp(e.readTime) && Number.isSafeInteger(e.at) && typeof e.checked === 'boolean')
      .map(({ readTime, at, checked }: Entry) => ({ readTime, at, checked }))
  } catch { return [] }
}
export function remember(entry: Entry) {
  try {
    localStorage.setItem(key, JSON.stringify([entry, ...history()].slice(0, 30)))
    return true
  } catch { return false }
}
export function overdue(entries: Entry[], now = Date.now()) {
  return !entries.some(e => {
    const age = now - Date.parse(e.readTime)
    return e.checked && age >= 0 && age < 7 * 86400000
  })
}
