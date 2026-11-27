/* =====================================================================
   "What happened" and "last time?", for any subject, by code.
   Recording by code needs a clear opening ("log …", "record …"), so it can
   never take a message that means something else; other ways of saying it
   are understood by the AI in chat. Nothing here knows any subject.
   ===================================================================== */
import { OTHER_TOPIC, type NumberValue } from "./entry.rules.js"

export interface Told {
  title: string
  dayOffset: 0 | -1
  numbers: NumberValue[]
}

const OPENING = /^(?:please\s+)?(?:log|record|note down|likh lo|likho)\b\s*(?:that\b)?\s*[:\-,]?\s*(.+)$/is
const YESTERDAY = /\b(yesterday|kal raat|last night)\b/i

// "30 kg", "₹500", "rs 1,200", "10 pages"; a number alone has no unit.
const NUMBER = /(?:(₹|\brs\.?\s*|\binr\s*|\$)\s*)?(\d+(?:,\d{2,3})*(?:\.\d+)?)(?:\s*(kgs?|g|gm|km|m|cm|mins?|minutes?|hrs?|hours?|pages?|reps?|sets?|times|%|rupees?|ml|l|litres?|kcal)(?![a-z]))?/gi

export const numbersWithUnits = (text: string): NumberValue[] =>
  [...text.matchAll(NUMBER)]
    .map((m) => {
      const money = m[1]?.trim().replace(/\.$/, "").toLowerCase()
      return { label: null, value: Number(m[2]!.replace(/,/g, "")), unit: money ? (money === "$" ? "$" : "₹") : (m[3]?.toLowerCase() ?? null) }
    })
    .filter((n) => Number.isFinite(n.value))
    .slice(0, 8)

export const toldByCode = (text: string): Told | null => {
  const m = OPENING.exec(text.trim())
  const title = m?.[1]?.replace(/\s+/g, " ").replace(/[.]+$/, "").trim()
  if (!title || title.endsWith("?")) return null
  return { title: title.slice(0, 200), dayOffset: YESTERDAY.test(title) ? -1 : 0, numbers: numbersWithUnits(title) }
}

/* ---- "last time?" ---- */

const ASKS = [
  /\blast time\b/i,
  /\bwhen did i last\b/i,
  /\bwhere did i (?:stop|leave off|get (?:up )?to)\b/i,
  /\bwhere was i\b/i,
  /\bpichli baar\b/i,
  /\bhistory of\b/i,
]

// Words of the question itself, not of the thing asked about.
const ASKING = new Set(
  "a about after again am an and any at be been before did do does done for from get got had has have how i in is it kya last leave main me much many my of off on or show stop stopped tell that the there this time to up was we were what when where which who with you your pichli baar maine mera meri tha thi the kiya kitna kitne".split(" "),
)

const words = (s: string): string[] => s.toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean)

/** The words naming what they ask about ([] = anything), or null when it isn't a "last time" question. */
export const recallAsk = (text: string): string[] | null => {
  const t = text.trim()
  if (t.length > 160 || !ASKS.some((re) => re.test(t))) return null
  return words(t).filter((w) => !ASKING.has(w))
}

export interface Past {
  title: string
  detail: string | null
  topic: string
  day: string // YYYY-MM-DD
  numbers: NumberValue[]
}

// "squats" finds "squat", "practising" finds "practice".
const same = (a: string, b: string): boolean => a === b || (a.length >= 4 && b.length >= 4 && a.slice(0, Math.max(4, Math.min(a.length, b.length) - 2)) === b.slice(0, Math.max(4, Math.min(a.length, b.length) - 2)))

/** Records about [subject], newest first: those matching the most words. [past] comes newest first. */
export const recall = (subject: string[], past: Past[]): Past[] => {
  if (!subject.length) return past
  const scored = past.map((p) => {
    const has = words(`${p.title} ${p.detail ?? ""} ${p.topic}`)
    return { p, score: subject.filter((w) => has.some((h) => same(w, h))).length }
  })
  const best = Math.max(0, ...scored.map((s) => s.score))
  return best ? scored.filter((s) => s.score === best).map((s) => s.p) : []
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]

export const dayWords = (day: string, today: string): string => {
  const d = new Date(`${day}T00:00:00Z`)
  const ago = Math.round((Date.parse(`${today}T00:00:00Z`) - d.getTime()) / 86_400_000)
  if (ago === 0) return "today"
  if (ago === 1) return "yesterday"
  return `${DAY_NAMES[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`
}

const line = (p: Past, today: string): string => `${dayWords(p.day, today)}: ${p.title}${p.detail ? ` (${p.detail})` : ""}`

export const recallReply = (found: Past[], today: string): string =>
  !found.length
    ? "I don't have that yet. Tell me with “log …” and I'll keep it."
    : [`Last time, ${line(found[0]!, today)}.`, ...(found[1] ? [`Before that, ${line(found[1], today)}.`] : [])].join("\n")

/** The part of their life it names, when one of theirs is in the words. */
export const topicFor = (title: string, topics: string[]): string => {
  const has = words(title)
  return topics.find((t) => words(t).some((w) => has.some((h) => same(w, h)))) ?? OTHER_TOPIC
}
