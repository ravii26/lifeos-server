/* =====================================================================
   Your life on one page, and the things that change it over time (plan F17,
   F28, GL7, GL11, E3, PP2). Pure rules: no database, no clock, no AI.

   One general mechanism turns anything given into action ("try it"):
   a book line, a video, a note → up to three small things to try → one is
   tried for 7 days → keep (it becomes one of their rules), change, or drop.
   Nothing here knows any subject.

   Stored as Entry rows with their own kinds, so no table changes:
     TRY    something being tried; date = the day it started
     RULE   a kept one, shown when it fits
     TRIED  dropped: "didn't work for me", kept as history
     IDEA   parked; date = the day to look again
     WIN    something they were glad they did
     VISION their long-term picture, in their words (one)
   ===================================================================== */

export const LIFE_KINDS = ["TRY", "RULE", "TRIED", "IDEA", "WIN", "VISION"] as const
export type LifeKind = (typeof LIFE_KINDS)[number]

const DAY = 86_400_000
export const addDays = (key: string, n: number): string => new Date(Date.parse(`${key}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10)
export const daysBetween = (from: string, to: string): number => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY)

const words = (s: string): string[] => s.toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter((w) => w.length > 2)
const STOP = new Set("the and for you your with that this from have are was were will can not but all any its into out our about what when how why who them they then than just like more most some such very".split(" "))
const content = (s: string): string[] => words(s).filter((w) => !STOP.has(w))
// "story" meets "stories", "list" meets "lists", "example" meets "examples".
const same = (a: string, b: string): boolean => {
  const n = Math.max(4, Math.min(a.length, b.length) - 1)
  return a === b || (a.length >= 4 && b.length >= 4 && a.slice(0, n) === b.slice(0, n))
}
const meets = (a: string[], b: string[]): boolean => a.some((x) => b.some((y) => same(x, y)))

/* ---- trying something for a week ---- */

export const TRY_DAYS = 7

/** Day n of 7, counted from the day it started (day 1). */
export const tryDay = (startKey: string, todayKey: string): number => Math.max(1, daysBetween(startKey, todayKey) + 1)

/** On day 7 or after, one tap: keep, change or drop. Not answering is fine. */
export const tryReady = (startKey: string, todayKey: string): boolean => tryDay(startKey, todayKey) >= TRY_DAYS

export const tryLine = (title: string, startKey: string, todayKey: string): string => {
  const d = tryDay(startKey, todayKey)
  return d >= TRY_DAYS ? `Trying: ${title}. A week in: keep it?` : `Trying: ${title} · day ${d} of ${TRY_DAYS}`
}

export const MAX_TRIES = 3
const LINK = /https?:\/\//i

/**
 * The AI's ideas of what to try, checked: at most three, short, no links, and
 * each must share a word with what they gave, so it stays about their text.
 */
export const checkTries = (raw: unknown, text: string): string[] => {
  if (!Array.isArray(raw)) return []
  const have = content(text)
  const out: string[] = []
  for (const r of raw) {
    const t = typeof r === "string" ? r.replace(/\s+/g, " ").trim().replace(/^["'\-•\d.)\s]+/, "").slice(0, 140) : ""
    if (t.length < 8 || LINK.test(t) || !meets(content(t), have)) continue
    if (out.some((o) => o.toLowerCase() === t.toLowerCase())) continue
    out.push(t)
    if (out.length === MAX_TRIES) break
  }
  return out
}

/** Without AI: their own sentences, as things to try. Nothing is invented. */
export const triesByCode = (text: string): string[] => {
  const parts = text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.replace(/^[\s\-•\d.)]+/, "").trim())
    .filter((s) => s.length >= 8 && !LINK.test(s))
  const out: string[] = []
  for (const p of parts) {
    const t = p.replace(/[.!?]+$/, "").slice(0, 140)
    if (!out.some((o) => o.toLowerCase() === t.toLowerCase())) out.push(t)
    if (out.length === MAX_TRIES) break
  }
  return out
}

/* ---- their rules, when they fit ---- */

/** A rule worth showing today: one whose words meet today's plans. */
export const ruleForToday = (rules: { title: string; topic: string }[], today: string[]): { title: string; topic: string } | null => {
  const have = today.flatMap(content)
  return rules.find((r) => meets([r.topic, r.title].flatMap(content), have)) ?? null
}

/* ---- ideas, parked ---- */

export const LOOK_AGAIN_DAYS = 30

/** "in 2 weeks", "in 3 months", "in 10 days"; otherwise a month. */
export const lookAgainKey = (text: string, todayKey: string): string => {
  const m = /\bin\s+(\d{1,2})\s*(day|week|month)s?\b/i.exec(text)
  if (!m) return addDays(todayKey, LOOK_AGAIN_DAYS)
  const n = Number(m[1])
  const unit = m[2]!.toLowerCase()
  return addDays(todayKey, unit === "day" ? n : unit === "week" ? n * 7 : n * 30)
}

export const ideaDue = (lookKey: string | null, todayKey: string): boolean => lookKey !== null && lookKey <= todayKey

/* ---- "still want this?" (GL7): once, for a goal long untouched ---- */

export const STILL_WANT_DAYS = 42

export interface GoalIn {
  id: string
  title: string
  areaName: string
  sinceKey: string // the later of when it was made and last kept
  lastDoneKey: string | null // anything done in its area
}

export const stillWant = (goals: GoalIn[], todayKey: string): GoalIn[] =>
  goals.filter((g) => daysBetween(g.sinceKey, todayKey) >= STILL_WANT_DAYS && (g.lastDoneKey === null || daysBetween(g.lastDoneKey, todayKey) >= STILL_WANT_DAYS))

/* ---- habits fading off the reminders once automatic (GL11, E6) ---- */

export const FADE_DAYS = 56
export const FADE_SHARE = 0.85

export interface HabitIn {
  id: string
  title: string
  createdKey: string
  hasReminder: boolean
  meantDays: number // days in the last 8 weeks it was meant for
  doneDays: number // of those, done
}

export const fading = (habits: HabitIn[], todayKey: string): HabitIn[] =>
  habits.filter((h) => h.hasReminder && daysBetween(h.createdKey, todayKey) >= FADE_DAYS && h.meantDays >= 20 && h.doneDays / h.meantDays >= FADE_SHARE)

/* ---- a new routine that rarely happens (RC7): once, keep it or let it go ---- */

export const RARE_FROM_DAYS = 14
export const RARE_UNTIL_DAYS = 42
export const RARE_SHARE = 0.25

export interface NewHabitIn {
  id: string
  title: string
  createdKey: string
  meantDays: number // days since it was added that it was meant for
  doneDays: number // of those, done
}

/** Added two to six weeks ago and done on a quarter of its days or fewer. Never nagged: asked once. */
export const rarelyHappens = (habits: NewHabitIn[], todayKey: string, asked: Set<string>): NewHabitIn[] =>
  habits.filter((h) => {
    const age = daysBetween(h.createdKey, todayKey)
    return !asked.has(h.id) && age >= RARE_FROM_DAYS && age <= RARE_UNTIL_DAYS && h.meantDays >= 6 && h.doneDays / h.meantDays <= RARE_SHARE
  })

/** The question, with no count of what didn't happen. */
export const rareLine = (title: string): string => `${title} has found little room since you added it. Keep it, or let it go for now?`

/* ---- a lighter week after a full one (E1, DS13) ---- */

export interface PushArea {
  id: string
  name: string
  weeklyMinutes: number | null
  lastWeekMinutes: number
}

const round15 = (m: number) => Math.max(15, Math.round(m / 15) * 15)

/**
 * Offered Monday to Wednesday when last week had far less room than planned:
 * each planned area asks about a quarter less this week. Never to zero, and
 * nothing changes until they say yes.
 */
export const lighterWeek = (areas: PushArea[], weekday: number): { line: string; changes: { id: string; name: string; from: number; to: number }[] } | null => {
  if (weekday < 1 || weekday > 3) return null
  const planned = areas.filter((a) => (a.weeklyMinutes ?? 0) > 15)
  const want = planned.reduce((s, a) => s + a.weeklyMinutes!, 0)
  const had = planned.reduce((s, a) => s + a.lastWeekMinutes, 0)
  if (!want || had >= want * 0.5) return null
  const changes = planned.map((a) => ({ id: a.id, name: a.name, from: a.weeklyMinutes!, to: round15(a.weeklyMinutes! * 0.75) })).filter((c) => c.to < c.from)
  return changes.length ? { line: "Last week was full. Want this week a bit lighter?", changes } : null
}

/* ---- someone to call, in free time (PP2) ---- */

export const CALL_AFTER_DAYS = 21

/** The person not spoken to for longest, when it has been a while. Only people with a known last contact. */
export const personToCall = (people: { id: string; name: string; lastKey: string | null }[], todayKey: string): { id: string; name: string; why: string } | null => {
  const known = people.filter((p) => p.lastKey && daysBetween(p.lastKey, todayKey) >= CALL_AFTER_DAYS).sort((a, b) => a.lastKey!.localeCompare(b.lastKey!))
  const p = known[0]
  if (!p) return null
  const days = daysBetween(p.lastKey!, todayKey)
  const when = days >= 14 ? `${Math.round(days / 7)} weeks` : `${days} days`
  return { id: p.id, name: p.name, why: `You last spoke about ${when} ago.` }
}

/* ---- one action, several goals (plan LN6, F13) ---- */

/**
 * Other areas a thing also moves: those whose name or goals share its words
 * ("record a 2-minute explanation in English" moves English as well as Study).
 * At most two, never its own area.
 */
export const alsoMoves = (title: string, ownArea: string | null, areas: { name: string; goals: string[] }[]): string[] => {
  const words = content(title)
  return areas
    .filter((a) => a.name !== ownArea && meets(words, [a.name, ...a.goals].flatMap(content)))
    .map((a) => a.name)
    .slice(0, 2)
}
