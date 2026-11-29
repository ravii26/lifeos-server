/* =====================================================================
   What a person gives Ally (a few words or a long document) becomes items
   of four general kinds, whatever the subject:
     PLAN      happens at a time or on days ("Mondays: chapter practice")
     TODO      done once, maybe by a date
     LOOKUP    information they will ask about (a list, a syllabus)
     HAPPENED  what they say took place, with any numbers
   The AI proposes; this code decides what is kept. Nothing may be invented:
   every item must point at words in the text, and a number that is not in
   the text is dropped. Nothing here knows any subject.
   ===================================================================== */

export const KINDS = ["PLAN", "TODO", "LOOKUP", "HAPPENED"] as const
export type Kind = (typeof KINDS)[number]

export const DAYS = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"] as const
export type Day = (typeof DAYS)[number]

export const MAX_TEXT = 24000
export const CHUNK = 4000
export const MAX_ITEMS = 200
export const OTHER_TOPIC = "Other"

export interface NumberValue {
  label: string | null
  value: number
  unit: string | null
}

export interface Item {
  kind: Kind
  /** The part of their life, in plain words ("Exam", "Shop"). */
  topic: string
  title: string
  detail: string | null
  days: Day[]
  time: string | null // "HH:mm"
  date: string | null // "YYYY-MM-DD": due, or the day it happened
  numbers: NumberValue[]
  /** The words of theirs it came from. */
  quote: string
}

const clean = (v: unknown, max: number): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "")

/** Lower case, one space, no punctuation: how two pieces of text are compared. */
const plain = (s: string): string =>
  s.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim()

const words = (s: string): string[] => plain(s).split(" ").filter((w) => w.length > 1)

/** Are the quoted words really theirs? Most of them must be in the text. */
export const quoted = (quote: string, text: string): boolean => {
  const q = words(quote)
  if (!q.length) return false
  const all = new Set(words(text))
  return q.filter((w) => all.has(w)).length / q.length >= 0.8
}

/** Every number written in the text, with thousands separators removed. */
export const numbersIn = (text: string): Set<number> =>
  new Set((text.replace(/(\d),(?=\d{2,3}\b)/g, "$1").match(/\d+(\.\d+)?/g) ?? []).map(Number))

const validDate = (v: unknown): string | null => {
  const s = clean(v, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null
  const d = new Date(`${s}T00:00:00Z`)
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s ? null : s
}

const validTime = (v: unknown): string | null => {
  const m = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(clean(v, 5))
  return m ? `${m[1].padStart(2, "0")}:${m[2]}` : null
}

const validDays = (v: unknown): Day[] => {
  if (!Array.isArray(v)) return []
  const got = new Set(v.map((d) => clean(d, 12).slice(0, 3).toUpperCase()))
  return DAYS.filter((d) => got.has(d))
}

/** Numbers stay only when the person wrote them. */
const validNumbers = (v: unknown, written: Set<number>): NumberValue[] => {
  if (!Array.isArray(v)) return []
  return v
    .map((n) => {
      const o = (n ?? {}) as Record<string, unknown>
      return { label: clean(o.label, 60) || null, value: Number(o.value), unit: clean(o.unit, 20) || null }
    })
    .filter((n) => Number.isFinite(n.value) && written.has(Math.abs(n.value)))
    .slice(0, 8)
}

/** One checked item, or null when it can't be kept. */
export const checkItem = (raw: unknown, text: string, written = numbersIn(text)): Item | null => {
  const o = (raw ?? {}) as Record<string, unknown>
  const kind = clean(o.kind, 10).toUpperCase() as Kind
  const title = clean(o.title, 200)
  const quote = clean(o.quote, 300)
  if (!KINDS.includes(kind) || !title || !quoted(quote, text)) return null
  return {
    kind,
    topic: clean(o.topic, 60) || OTHER_TOPIC,
    title,
    detail: clean(o.detail, 1000) || null,
    days: kind === "PLAN" ? validDays(o.days) : [],
    time: kind === "PLAN" || kind === "TODO" ? validTime(o.time) : null,
    date: validDate(o.date),
    numbers: validNumbers(o.numbers, written),
    quote,
  }
}

/** The AI's list, checked, without repeats. */
export const checkItems = (raw: unknown, text: string): Item[] => {
  if (!Array.isArray(raw)) return []
  const written = numbersIn(text)
  const seen = new Set<string>()
  const out: Item[] = []
  for (const r of raw) {
    const item = checkItem(r, text, written)
    if (!item) continue
    const key = [item.kind, plain(item.topic), plain(item.title), item.days.join(), item.time, item.date, plain(item.detail ?? "")].join("|")
    if (seen.has(key)) continue
    seen.add(key)
    out.push(item)
    if (out.length === MAX_ITEMS) break
  }
  return out
}

/** A long document in pieces the AI can read, cut between lines. */
export const chunks = (text: string, size = CHUNK): string[] => {
  const out: string[] = []
  let part = ""
  for (let line of text.split("\n")) {
    while (line.length > size) {
      const space = line.lastIndexOf(" ", size)
      const at = space > size / 2 ? space : size
      if (part) out.push(part)
      part = ""
      out.push(line.slice(0, at))
      line = line.slice(at).trimStart()
    }
    if (part && part.length + line.length + 1 > size) {
      out.push(part)
      part = ""
    }
    part = part ? `${part}\n${line}` : line
  }
  if (part.trim()) out.push(part)
  return out
}

const WEEKDAY = /^(mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?|sun)(?:day)?s?\s*[:\-–]\s*(.+)$/i
// "Tuesday", "Tuesday:", "Tuesday - Back and biceps:" on a line of its own.
const DAY_HEADING = /^(mon|tue(?:s)?|wed(?:nes)?|thu(?:r|rs)?|fri|sat(?:ur)?|sun)(?:day)?s?(?:\s*[\-–(]\s*([^:]*?)\)?)?\s*:?$/i

/** Without AI: keep every line, sorted only by what is plain to see. */
export const understandByCode = (text: string): Item[] => {
  let topic = OTHER_TOPIC
  let under: { days: Day[]; label: string | null } | null = null
  const out: Item[] = []
  for (const raw of text.split(/\n|;/)) {
    const line = raw.replace(/^\s*([-*•]|\d+[.)])\s*/, "").trim()
    if (!line) continue
    const heading = line.length <= 60 ? DAY_HEADING.exec(line) : null
    if (heading) {
      under = { days: validDays([heading[1]]), label: heading[2]?.trim() || null }
      continue
    }
    // A short line ending in ":" names what follows.
    if (/:$/.test(line) && line.length <= 60) {
      topic = line.slice(0, -1).trim() || OTHER_TOPIC
      under = null
      continue
    }
    const day = WEEKDAY.exec(line)
    out.push({
      kind: day || under ? "PLAN" : "LOOKUP",
      topic,
      title: (day ? day[2] : line).slice(0, 200),
      detail: day ? null : (under?.label ?? null),
      days: day ? validDays([day[1]]) : (under?.days ?? []),
      time: null,
      date: null,
      numbers: [],
      quote: line.slice(0, 300),
    })
    if (out.length === MAX_ITEMS) break
  }
  return out
}
