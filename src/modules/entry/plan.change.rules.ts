/* =====================================================================
   Changes to a person's own planned things for one day, kept as entries,
   so every place that reads the day (Today, the morning message, "what now",
   free time) sees the same thing. General, not about any activity:

   - Follow what you did (GY6): the plan for today was A, they did B, and B
     is planned on a later day this week in the same part of life. B's day
     gets A instead; nothing is "missed". (kind PLAN_SWAP: date = that later
     day, title = B's plan, detail = A's plan.)
   - Move to the evening (RC5): a late morning moves today's morning plans to
     the evening, today only. (kind PLAN_MOVE: date = today, title = the plan,
     detail = the new "HH:MM".)
   - Fades from the morning (MO7): a plan done on most of its days for four
     weeks runs by itself; the morning message stops listing it, said once.
     (kind PLAN_FADED: title = the plan.)
   Pure rules.
   ===================================================================== */
import type { Plan } from "./when.rules.js"

export interface PlanChange {
  kind: "PLAN_SWAP" | "PLAN_MOVE"
  date: string
  title: string
  detail: string | null
}

const DAYS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"]
const dayCode = (key: string) => DAYS[new Date(`${key}T00:00:00Z`).getUTCDay()]!
const addDays = (key: string, n: number) => new Date(Date.parse(`${key}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)

const words = (s: string) => s.toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter((w) => w.length > 2)
const shared = (a: string, b: string) => {
  const x = new Set(words(a))
  return words(b).filter((w) => x.has(w)).length
}
/** The words that tell plans in one part of life apart ("chest", "legs"), not the shared ones ("gym"). */
const distinct = (title: string, siblings: string[]) => {
  const common = new Set(siblings.flatMap(words).filter((w, i, all) => all.indexOf(w) !== i))
  return words(title).filter((w) => !common.has(w))
}

/** The plans for one day, with that day's changes applied. */
export const applyChanges = (plans: Plan[], date: string, changes: PlanChange[]): Plan[] => {
  let out = [...plans]
  for (const c of changes.filter((x) => x.date === date)) {
    if (c.kind === "PLAN_SWAP") {
      const i = out.findIndex((p) => p.title === c.title)
      if (i >= 0 && c.detail) out[i] = { ...out[i]!, title: c.detail }
    } else if (c.kind === "PLAN_MOVE") {
      out = out.map((p) => (p.title === c.title ? { ...p, time: c.detail } : p))
    }
  }
  return out
}

/**
 * They did B today while A was planned (GY6): when B is the plan of a later
 * day this week in the same part of life, that day gets A. Null otherwise.
 */
export const followWhatYouDid = (o: { today: string; plans: Plan[]; did: string; topic: string | null }): { swap: PlanChange; planned: string; movedTo: string } | null => {
  const todayCode = dayCode(o.today)
  const same = o.plans.filter((p) => !o.topic || p.topic === o.topic)
  const titles = same.map((p) => p.title)
  const todays = same.filter((p) => p.days.includes(todayCode))
  if (!todays.length) return null
  // What they did is not today's plan.
  const isToday = todays.some((p) => distinct(p.title, titles).some((w) => words(o.did).includes(w)))
  if (isToday) return null
  for (let n = 1; n <= 6; n++) {
    const day = addDays(o.today, n)
    if (dayCode(day) === "MON" && n > 1) break // this week only
    const later = same.find((p) => p.days.includes(dayCode(day)) && !p.days.includes(todayCode))
    if (!later) continue
    const key = distinct(later.title, titles)
    if (!key.length || !key.some((w) => words(o.did).includes(w))) continue
    const planned = todays.find((p) => shared(p.title, later.title) > 0) ?? todays[0]!
    return { swap: { kind: "PLAN_SWAP", date: day, title: later.title, detail: planned.title }, planned: planned.title, movedTo: day }
  }
  return null
}

/** A late morning (RC5): today's plans before noon move to the evening start, in order. */
export const moveMorningToEvening = (plans: Plan[], today: string, eveningStart: string): PlanChange[] => {
  const [h, m] = eveningStart.split(":").map(Number) as [number, number]
  let at = h * 60 + m
  return plans
    .filter((p) => p.days.includes(dayCode(today)) && p.time && p.time < "12:00" && !heldExactly(p.title))
    .sort((a, b) => a.time!.localeCompare(b.time!))
    .map((p) => {
      const c: PlanChange = { kind: "PLAN_MOVE", date: today, title: p.title, detail: `${String(Math.floor(at / 60) % 24).padStart(2, "0")}:${String(at % 60).padStart(2, "0")}` }
      at += 45
      return c
    })
}

/**
 * Runs by itself (MO7): planned on at least 12 days of the last four weeks
 * and done on 85% or more of them.
 */
export const fadesFromMorning = (o: { meant: number; done: number }): boolean => o.meant >= 12 && o.done / o.meant >= 0.85

/**
 * A doctor's plan (LC6): medicine, doses, physio. Held exactly as given:
 * never a smaller version, never moved, swapped or made lighter by Ally.
 */
export const heldExactly = (title: string): boolean =>
  /\b(?:tablets?|tab|capsules?|caps|\d+\s?mg|\d+\s?ml|doses?|syrup|medicines?|meds|insulin|injection|inhaler|eye\s+drops|drops|physio(?:therapy)?|prescribed|as\s+advised|doctor'?s|dr\.?\s)\b/i.test(title)

/** For each plan, the days it was meant in the 28 days before today, and on how many something matching it was told. */
export const planRecord = (plans: Plan[], past: { title: string; day: string }[], today: string): { title: string; meant: number; done: number }[] =>
  plans.map((p) => {
    const key = words(p.title)
    const needed = Math.min(2, key.length)
    let meant = 0
    let done = 0
    for (let n = 1; n <= 28; n++) {
      const day = addDays(today, -n)
      if (!p.days.includes(dayCode(day))) continue
      meant++
      if (needed > 0 && past.some((x) => x.day === day && key.filter((w) => words(x.title).includes(w)).length >= needed)) done++
    }
    return { title: p.title, meant, done }
  })
