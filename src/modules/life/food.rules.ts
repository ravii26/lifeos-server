/* =====================================================================
   Food log, only for those who turn it on (plan Part J: FD4; the founder,
   29 Nov: "whoever wants it"). Off by default: nothing about food is asked,
   shown or counted until the person switches it on in You.

   - "had 2 eggs and dal for lunch", "food: paneer roll, curd": kept for
     today with a rough protein count from a small table of common foods.
     Anything not in the table is kept and not counted, and says so.
   - With a protein target set, one quiet hint on Now in the evening when
     the day looks short, with foods they already eat. Never a buzz.
   Pure rules; no AI. Rough on purpose: a guide, never a score.
   ===================================================================== */

export const FOOD_MODULE = "FOOD_LOG"

/** Grams of protein in one usual serving, and the words that name it. */
const TABLE: { words: RegExp; grams: number; unit: string }[] = [
  { words: /\beggs?\b|\bomelet(?:te)?s?\b|\banda\b/i, grams: 6, unit: "egg" },
  { words: /\bpaneer\b/i, grams: 14, unit: "serving" },
  { words: /\btofu\b/i, grams: 10, unit: "serving" },
  { words: /\bsoya\b|\bsoy\s+chunks\b/i, grams: 15, unit: "serving" },
  { words: /\bchicken\b/i, grams: 25, unit: "serving" },
  { words: /\bfish\b/i, grams: 22, unit: "serving" },
  { words: /\bmutton\b|\bmeat\b/i, grams: 22, unit: "serving" },
  { words: /\bwhey\b|\bprotein\s+(?:shake|scoop)\b/i, grams: 24, unit: "scoop" },
  { words: /\bdal\b|\bdaal\b|\blentils?\b/i, grams: 9, unit: "bowl" },
  { words: /\brajma\b|\bkidney\s+beans\b/i, grams: 9, unit: "bowl" },
  { words: /\bchana\b|\bchole\b|\bchickpeas?\b/i, grams: 11, unit: "bowl" },
  { words: /\bsprouts\b/i, grams: 7, unit: "bowl" },
  { words: /\bcurd\b|\bdahi\b|\byogh?urt\b/i, grams: 8, unit: "bowl" },
  { words: /\bmilk\b/i, grams: 8, unit: "glass" },
  { words: /\bbuttermilk\b|\bchaas\b|\blassi\b/i, grams: 4, unit: "glass" },
  { words: /\bpeanuts?\b|\bgroundnuts?\b/i, grams: 7, unit: "handful" },
  { words: /\balmonds?\b|\bnuts\b/i, grams: 5, unit: "handful" },
  { words: /\broti\b|\bchapati\b|\bphulka\b/i, grams: 3, unit: "roti" },
  { words: /\bparatha\b|\bthepla\b/i, grams: 4, unit: "piece" },
  { words: /\brice\b/i, grams: 4, unit: "bowl" },
  { words: /\boats\b|\bporridge\b/i, grams: 5, unit: "bowl" },
  { words: /\bbread\b|\btoast\b/i, grams: 3, unit: "slice" },
  { words: /\bidli\b/i, grams: 2, unit: "idli" },
  { words: /\bdosa\b/i, grams: 3, unit: "dosa" },
  { words: /\bpoha\b|\bupma\b/i, grams: 4, unit: "plate" },
]

const NUM: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, half: 0.5 }

export interface FoodItem {
  text: string
  grams: number | null // null: not in the table, kept but not counted
}

/** Each part of what they ate, with a rough protein count. */
export const foodItems = (said: string): FoodItem[] =>
  said
    .split(/\s*(?:,|;|\+|&|\band\b|\bwith\b)\s*/i)
    .map((p) => p.trim().replace(/[.!]+$/, ""))
    .filter((p) => p.length >= 2 && p.length <= 80)
    .slice(0, 12)
    .map((p) => {
      const hit = TABLE.find((t) => t.words.test(p))
      if (!hit) return { text: p, grams: null }
      const m = /^(\d+(?:\.\d+)?|a|an|one|two|three|four|five|six|half)\b/i.exec(p)
      const n = m ? (Number.isNaN(Number(m[1])) ? NUM[m[1]!.toLowerCase()]! : Number(m[1])) : 1
      return { text: p, grams: Math.round(hit.grams * Math.min(n, 12)) }
    })

export const proteinOf = (items: FoodItem[]): number => items.reduce((s, i) => s + (i.grams ?? 0), 0)

/** "had … for lunch", "ate …", "food: …", "breakfast: …". Null for anything else. */
export const foodSaid = (text: string): { what: string; meal: string | null } | null => {
  const t = text.trim()
  if (!t || t.length > 300 || /\?\s*$/.test(t)) return null
  let m = /^(?:food|log\s+food|ate|i\s+ate|had|i\s+had|just\s+had)\s*[:\-–]?\s+(.+?)(?:\s+(?:for|at)\s+(breakfast|lunch|dinner|snacks?|tea))?[.!]?$/i.exec(t)
  if (m) {
    // "had a long day" is not food: plain "had"/"ate" needs a meal word or a known food.
    const plainVerb = !/^(?:food|log\s+food)/i.test(t)
    if (plainVerb && !m[2] && !TABLE.some((x) => x.words.test(m![1]!))) return null
    return { what: m[1]!, meal: m[2]?.toLowerCase() ?? null }
  }
  m = /^(breakfast|lunch|dinner|snacks?)\s*[:\-–]\s*(.+?)[.!]?$/i.exec(t)
  if (m) return { what: m[2]!, meal: m[1]!.toLowerCase() }
  return null
}

/** What chat says back: the rough count, and what wasn't counted. */
export const foodReply = (items: FoodItem[], today: number, target: number | null): string => {
  const counted = proteinOf(items)
  const unknown = items.filter((i) => i.grams === null).map((i) => i.text)
  const head = counted > 0 ? `Kept. About ${counted} g protein there` : "Kept"
  const day = target ? `; about ${today} g of ${target} today.` : `; about ${today} g today.`
  const rest = unknown.length ? ` Not counted: ${unknown.slice(0, 3).join(", ")}.` : ""
  return `${head}${day}${rest}`
}

/**
 * The evening hint (FD4): from 6 PM, with a target, when the day is under
 * 60% of it. Names foods from the table they already logged lately, so it
 * fits what they eat. Null otherwise; never said twice in a day (the app
 * shows it once on Now).
 */
export const proteinHint = (o: { hour: number; today: number; target: number | null; usual: string[] }): string | null => {
  if (!o.target || o.hour < 18 || o.hour >= 23 || o.today >= o.target * 0.6) return null
  const picks = [...new Set(o.usual)].slice(0, 2)
  const ideas = picks.length ? picks.join(" or ") : "dal, paneer or curd"
  return `About ${o.today} g protein so far today. ${ideas.charAt(0).toUpperCase() + ideas.slice(1)} with dinner would help.`
}

/** "protein target 120", "set protein goal to 100 g". */
export const targetSaid = (text: string): number | null => {
  const m = /\bprotein\s+(?:target|goal)\s*(?:is|to|of|:)?\s*(\d{2,3})\s*g?\b/i.exec(text)
  if (!m) return null
  const n = Number(m[1])
  return n >= 30 && n <= 300 ? n : null
}
