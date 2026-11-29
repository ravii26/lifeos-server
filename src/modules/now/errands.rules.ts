/* =====================================================================
   Errands batched by place (plan Part J: WE4). An open to-do that names a
   place ("buy batteries at the market", "return the book to the library",
   "pick up medicines from the pharmacy") goes on one card, grouped by where
   it is done, so one trip covers several. Nothing about any place is known:
   the place is the person's own word. Pure rules.
   ===================================================================== */

/** Words that start an errand, so "at the gym: bench 50" is not taken for one. */
const ERRAND = /^(?:buy|get|pick\s+up|collect|drop(?:\s+off)?|return|pay|deposit|withdraw|post|send|print|photocopy|xerox|recharge|repair|fix|renew|submit|order|book|fetch|bring)\b/i

/** "… at the market", "… from the pharmacy", "… to the bank", "… at D-Mart". */
const PLACE = /\b(?:at|from|to|in)\s+(?:the\s+)?([A-Za-z][\w'&.-]*(?:\s+[A-Z][\w'&.-]*)?|[a-z]+\s+(?:shop|store|office|market|centre|center))\s*$/

const plain = (s: string) => s.replace(/[.!]+$/, "").trim()

/** The place an errand is done, in its own words, or null. */
export const errandPlace = (title: string): string | null => {
  const t = plain(title)
  if (!ERRAND.test(t)) return null
  const m = PLACE.exec(t)
  if (!m) return null
  const place = m[1]!.trim()
  if (/^(?:home|work|office|morning|evening|night|weekend|time|once|all)$/i.test(place)) return null
  return place.charAt(0).toUpperCase() + place.slice(1)
}

export interface ErrandIn {
  id: string
  title: string
}

/** Errands with a place, grouped by it; only places with something on them, most first. */
export const errandsByPlace = (tasks: ErrandIn[]): { place: string; items: ErrandIn[] }[] => {
  const groups = new Map<string, { place: string; items: ErrandIn[] }>()
  for (const t of tasks) {
    const p = errandPlace(t.title)
    if (!p) continue
    const key = p.toLowerCase()
    const g = groups.get(key) ?? { place: p, items: [] }
    g.items.push(t)
    groups.set(key, g)
  }
  return [...groups.values()].sort((a, b) => b.items.length - a.items.length || a.place.localeCompare(b.place)).slice(0, 5)
}

/** Shown when one trip would cover more than one thing, or there are several places. */
export const worthACard = (groups: { items: unknown[] }[]): boolean =>
  groups.reduce((n, g) => n + g.items.length, 0) >= 2
