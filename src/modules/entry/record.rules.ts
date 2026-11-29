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

/* ---- the same thing said plainly, without "log" ---- */

// Words that say something already happened. Past forms only, so a plan
// ("pay Raj 500") or a wish never matches.
const DID = /\b(paid|did|done|finished|completed|ran|walked|read|sold|bought|gave|got|took|ate|had|made|called|spent|cooked|cleaned|practi[cs]ed|played|wrote|studied|learned|learnt|lifted|swam|cycled|watched|sent|submitted|delivered|received|returned|fixed|visited|met|slept|woke|went|came|saved|earned|kiya|kar liya|ho gaya|diya|liya|padha|khaya)\b/i
// Anything about later, a question or an instruction is not a record.
const NOT_DONE = /\?|\b(will|shall|tomorrow|tonight|later|next|remind|need to|have to|has to|must|should|want to|wants to|going to|gonna|plan|planning|try to|let'?s|please|can you|could you|kal\b|karna|karunga|karungi|chahiye)\b/i
// Feelings go to the comfort replies, not into a record.
const FEELING = /\b(feel|feeling|felt|sad|low|tired|stressed|anxious|angry|lonely|upset|depressed|bad day|hurt|cried|crying|overwhelmed|udaas|thak)\b/i
// Asking Ally for something, not telling it.
const ASKING_ALLY = /^(what|why|how|when|where|who|which|show|tell|give|make|add|set|delete|remove|stop|start|help|find)\b/i

/**
 * "Raj paid 500", "finished chapter 3", "did 3 sets of squats, 30 kg": kept as
 * something that happened without saying "log". Short, plain statements with a
 * past-tense word only; everything else goes on to the rest of chat. A wrong
 * catch is one Undo away.
 */
export const toldPlainly = (text: string): Told | null => {
  const t = text.trim().replace(/[.!]+$/, "")
  const n = t.split(/\s+/).length
  if (n < 2 || n > 16 || t.length > 160 || !DID.test(t) || NOT_DONE.test(t) || FEELING.test(t) || ASKING_ALLY.test(t)) return null
  return { title: t.slice(0, 200), dayOffset: YESTERDAY.test(t) ? -1 : 0, numbers: numbersWithUnits(t) }
}

/** Shorthand with sets and reps, without "log" (CP1): "bench 52.5 3x8", "pushups 3x15", "squat 60kg 5x5". */
const SHORTHAND = /^([a-z][a-z .'-]{1,30}?)\s+(?:\d+(?:\.\d+)?\s*(?:kg|kgs|lb|lbs)?\s+)?\d{1,2}\s*[x×*]\s*\d{1,3}(?:\s*[x×*]\s*\d{1,3})?$/i

export const toldShorthand = (text: string): Told | null => {
  const t = text.trim().replace(/[.!]+$/, "")
  if (!SHORTHAND.test(t)) return null
  return { title: t.slice(0, 200), dayOffset: 0, numbers: numbersWithUnits(t) }
}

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

/* ---- when they start something: last time, and where they stopped ---- */

export const STOPPED = "Stopped at: "

/**
 * What they did the last time they did this, and the newest "where I stopped"
 * note, for the doing-it screen. Stricter than "last time?" in chat: a wrong
 * "last time" on the screen is worse than none, so two of its words must
 * match (or the only one). [past] comes newest first.
 */
export const lastFor = (about: string, past: Past[], today: string): { last: string | null; lastTitle: string | null; stoppedAt: string | null; numbers: NumberValue[] } => {
  // Numbers stay: "Song 2" is not "Song 5".
  const subject = [...new Set(words(about).filter((w) => (w.length > 2 || /^\d+$/.test(w)) && !ASKING.has(w)))]
  const none = { last: null, lastTitle: null, stoppedAt: null, numbers: [] }
  if (!subject.length) return none
  const needed = Math.min(2, subject.length)
  const found = past.filter((p) => p.day <= today && subject.filter((w) => words(`${p.title} ${p.topic}`).some((h) => same(w, h))).length >= needed)
  const first = found[0]
  if (!first) return none
  const stop = found.find((p) => p.detail?.startsWith(STOPPED))
  const detail = first.detail && !first.detail.startsWith(STOPPED) ? ` (${first.detail})` : ""
  return {
    last: `${dayWords(first.day, today)}: ${first.title}${detail}`,
    // Its words exactly, so "Same as last time" can keep one more just like it.
    lastTitle: first.title,
    stoppedAt: stop ? stop.detail!.slice(STOPPED.length) : null,
    numbers: first.numbers,
  }
}

/* ---- bests and plateaus, for anything with numbers (plan F2, GY3, GY10) ---- */

// The number that says how much: the first with a unit that isn't a count of
// reps, sets or times ("30 kg x 10" → 30 kg), else the first number.
const measure = (n: NumberValue[]): NumberValue | undefined => n.find((x) => x.unit && !/^(reps?|sets?|times)$/i.test(x.unit)) ?? n[0]

// Records of the same thing: their words (not their numbers) mostly meet.
const sameThing = (title: string, p: Past): boolean => {
  const subject = [...new Set(words(title).filter((w) => w.length > 2 && !/\d/.test(w) && !ASKING.has(w)))]
  if (!subject.length) return false
  const has = words(`${p.title} ${p.topic}`)
  return subject.filter((w) => has.some((h) => same(w, h))).length >= Math.min(2, subject.length)
}

/** "New best: 32.5 kg." when this beats every earlier record of the same thing (at least two before it). */
export const newBest = (now: { title: string; numbers: NumberValue[] }, past: Past[]): string | null => {
  const m = measure(now.numbers)
  if (!m) return null
  const before = past.filter((p) => sameThing(now.title, p)).map((p) => measure(p.numbers)).filter((x): x is NumberValue => !!x && x.unit === m.unit)
  if (before.length < 2) return null
  return m.value > Math.max(...before.map((x) => x.value)) ? `New best: ${m.value}${m.unit ? ` ${m.unit}` : ""}.` : null
}

/** Said once on the doing-it screen when the same number has held for 2+ weeks: an idea, never a judgement. */
export const steady = (about: string, past: Past[], today: string): string | null => {
  const recent = past.filter((p) => sameThing(about, p) && measure(p.numbers) && Date.parse(`${today}T00:00:00Z`) - Date.parse(`${p.day}T00:00:00Z`) <= 28 * 86_400_000)
  if (recent.length < 3) return null
  const values = new Set(recent.map((p) => `${measure(p.numbers)!.value}${measure(p.numbers)!.unit ?? ""}`))
  const days = (Date.parse(`${recent[0]!.day}T00:00:00Z`) - Date.parse(`${recent[recent.length - 1]!.day}T00:00:00Z`)) / 86_400_000
  if (values.size !== 1 || days < 14) return null
  return `Same for ${Math.max(2, Math.round(days / 7))} weeks. A lighter week, or a different version, often moves it again.`
}

/** The part of their life it names, when one of theirs is in the words. */
export const topicFor = (title: string, topics: string[]): string => {
  const has = words(title)
  return topics.find((t) => words(t).some((w) => has.some((h) => same(w, h)))) ?? OTHER_TOPIC
}
