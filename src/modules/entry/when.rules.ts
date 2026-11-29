/* =====================================================================
   "What now?" and "what's on tomorrow?" answered from the person's own
   plan, what already happened, what is due, and the time. Any subject.
   Rules only. When their own things don't answer, the result is null and
   the rest of Ally answers.
   ===================================================================== */
import { toMin, type DayBlock } from "../now/now.rules.js"
import { dayWords, recall, type Past } from "./record.rules.js"
import { DAYS, type Day } from "./entry.rules.js"
import { applyChanges, type PlanChange } from "./plan.change.rules.js"

export interface Plan {
  title: string
  detail: string | null
  topic: string
  days: string[]
  time: string | null
}

export interface Due {
  title: string
  day: string // YYYY-MM-DD
}

export interface When {
  today: string // YYYY-MM-DD
  nowMin: number
  blocks: DayBlock[]
  plans: Plan[]
  due: Due[]
  past: Past[] // newest first
  // This week's changes to their own plans (plan.change.rules.ts).
  changes?: PlanChange[]
}

const dayCode = (date: string): Day => DAYS[(new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7]!
export const addDays = (date: string, n: number): string => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)

/** Their night: before the day starts, or after it ends. A day that runs to 24:00 has no known bedtime. */
export const nightOf = (blocks: DayBlock[], nowMin: number): "before" | "after" | null => {
  const first = blocks[0]
  const last = blocks[blocks.length - 1]
  if (!first || !last) return null
  if (nowMin < toMin(first.start)) return "before"
  return toMin(last.end) < 24 * 60 && nowMin >= toMin(last.end) ? "after" : null
}

const plansOn = (plans: Plan[], date: string, changes: PlanChange[] = []): Plan[] =>
  applyChanges(plans.filter((p) => p.days.includes(dayCode(date))), date, changes).sort((a, b) => (a.time ?? "99:99").localeCompare(b.time ?? "99:99"))

const words = (s: string): string[] => s.toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter((w) => w.length > 2)

/** Did they already tell Ally they did this today? */
const doneToday = (plan: Plan, w: When): boolean => {
  const subject = words(plan.title)
  const needed = Math.min(2, subject.length)
  return needed > 0 && w.past.some((p) => p.day === w.today && subject.filter((s) => recall([s], [p]).length).length >= needed)
}

/** "Last time …" about the same thing, if there is one from an earlier day. */
const lastTime = (plan: Plan, w: When): string => {
  const earlier = w.past.filter((p) => p.day < w.today)
  const found = recall(words(`${plan.title} ${plan.topic === "Other" ? "" : plan.topic}`), earlier)[0]
  return found ? ` Last time, ${dayWords(found.day, w.today)}: ${found.title}.` : ""
}

const named = (p: Plan): string => `${p.title}${p.detail ? ` (${p.detail})` : ""}`

export const whatNow = (w: When): string | null => {
  const night = nightOf(w.blocks, w.nowMin)
  if (night) {
    const next = night === "before" ? w.today : addDays(w.today, 1)
    const first = plansOn(w.plans, next, w.changes)[0]
    const first2 = first ? ` ${night === "before" ? "When you're up" : "Tomorrow first"}: ${named(first)}${first.time ? ` at ${first.time}` : ""}.` : ""
    return `It's your night. Sleep is the thing to do now.${first2}`
  }

  const today = plansOn(w.plans, w.today, w.changes).filter((p) => !doneToday(p, w))
  const atWork = w.blocks.find((b) => w.nowMin >= toMin(b.start) && w.nowMin < toMin(b.end))?.block === "OFFICE"

  const timed = today.filter((p) => p.time)
  const current = timed.find((p) => toMin(p.time!) >= w.nowMin - 45 && toMin(p.time!) <= w.nowMin + 20)
  if (current) return `Now (${current.time}): ${named(current)}.${lastTime(current, w)}`
  // At work only what has a time of its own is said; the rest of Ally decides the rest.
  if (atWork) return null

  const overdue = w.due.find((d) => d.day <= w.today)
  if (overdue) return `Due ${overdue.day === w.today ? "today" : "now"}: ${overdue.title}.`

  const next = timed.find((p) => toMin(p.time!) > w.nowMin)
  const anytime = today.find((p) => !p.time)
  if (anytime) return `Today: ${named(anytime)}.${lastTime(anytime, w)}${next ? ` At ${next.time}: ${next.title}.` : ""}`
  if (next) return `Next, at ${next.time}: ${named(next)}.${lastTime(next, w)}`
  return null
}

/** The weekdays named in a message, as plan day codes: what else the AI must be shown. */
export const daysNamed = (text: string): Day[] =>
  WEEKDAYS.flatMap((w, i) => (new RegExp(`\\b${w}`, "i").test(text) ? [DAYS[i]!] : []))

/** The day's planned things; for today, without what they said they did. */
export const plansFor = (w: When, date: string): Plan[] => plansOn(w.plans, date, w.changes).filter((p) => date !== w.today || !doneToday(p, w))

/** For Today: today's planned things, and the line about this moment. Nothing at night. */
export const todayView = (w: When) => {
  const night = nightOf(w.blocks, w.nowMin) !== null
  return {
    night,
    now: night ? null : whatNow(w),
    plans: night ? [] : plansOn(w.plans, w.today, w.changes).map((p) => ({ title: p.title, detail: p.detail, topic: p.topic, time: p.time, done: doneToday(p, w) })),
  }
}

/* ---- "what's on tomorrow?" ---- */

const WEEKDAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]

const NOW_ASK = /^(?:so\s+)?(?:what(?:'s| is)? now|what next|what(?:'s| is) next|what (?:should|do|can) i (?:do|work on)(?: right)?(?: now| next)?|ab kya (?:karu|karun|karna hai)|what to do now)\s*\??$/i
export const asksNow = (text: string): boolean => NOW_ASK.test(text.trim())

// A question about a named day: "what's on tomorrow", "what I have to do on
// Tuesday", "on Tuesday what should I do", "show my workout for Friday".
const DAY_WORD = "(today|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday)"
const DAY_ASK = new RegExp(
  `^(?:(?:so|and|ok(?:ay)?|hey)[, ]+)?(?:(?:on\\s+)?${DAY_WORD}[, ]+)?(?:what|which|show|tell me|give me)\\b.*$|^(?:my\\s+)?${DAY_WORD}(?:'s)?\\s+(?:plan|workout|schedule|timetable|list|routine)\\s*\\??$`,
  "i",
)
const NAMED_DAY = new RegExp(`\\b${DAY_WORD}\\b`, "i")
const HINDI_DAY = /^(aaj|kal) kya\b/i
// Questions about something other than what the day holds.
const OTHER_SUBJECT = /\b(eat|cook|say|call|wear|buy|study|read|watch|play|pay|spend|spent|did|was|were|happened|weather|time)\b/i

/** The day they ask about, or null when it isn't a question about a day. */
export const dayAsked = (text: string, today: string): string | null => {
  const t = text.trim()
  const hindi = HINDI_DAY.exec(t)?.[1]?.toLowerCase()
  const named = DAY_ASK.test(t) ? NAMED_DAY.exec(t)?.[1]?.toLowerCase() : undefined
  // "what should I eat today" is about food, not about the day: leave it.
  if (!(named || hindi) || t.split(/\s+/).length > 12 || OTHER_SUBJECT.test(t)) return null
  const word = hindi ?? named!
  if (word === "today" || word === "aaj") return today
  if (word === "tomorrow" || word === "kal") return addDays(today, 1)
  const wanted = WEEKDAYS.indexOf(word)
  const from = DAYS.indexOf(dayCode(today))
  return addDays(today, (wanted - from + 7) % 7)
}

export const dayReply = (w: When, date: string): string | null => {
  const plans = plansOn(w.plans, date, w.changes)
  const due = w.due.filter((d) => d.day === date)
  if (!plans.length && !due.length) return null
  const label = date === w.today ? "Today" : date === addDays(w.today, 1) ? "Tomorrow" : dayWords(date, w.today)
  return [`${label}:`, ...plans.map((p) => `• ${p.time ? `${p.time} ` : ""}${named(p)}`), ...due.map((d) => `• Due: ${d.title}`)].join("\n")
}
