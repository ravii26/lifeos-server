/* =====================================================================
   The free-time message, after the person says their energy (plan Part I,
   moment 1): one thing with why, then "Something else" walks the list, then
   rest. Low energy puts small things first and always says rest counts.
   Pure rules: the picks come from free.rules.ts, their own planned things
   from what they gave Ally.
   ===================================================================== */
import type { Energy, FreePick } from "./free.rules.js"

export interface OwnPlan {
  title: string
  detail: string | null
  topic: string
}

export interface OnePick {
  kind: "PICK" | "REST"
  title: string
  body: string
  sourceType: FreePick["sourceType"] | "ENTRY" | "PERSON" | null
  sourceId: string | null
  topic: string | null
  minutes: number
  count: number | null
  minimum: string
  smaller: boolean
  areaId: string | null
  areaName: string | null
  // Which one this is, so "Something else" asks for the next.
  index: number
  more: boolean
}

const REST_BODY = "Rest counts too."

const rest = (title: string, index: number): OnePick => ({
  kind: "REST",
  title,
  body: REST_BODY,
  sourceType: null,
  sourceId: null,
  topic: null,
  minutes: 0,
  count: null,
  minimum: "",
  smaller: false,
  areaId: null,
  areaName: null,
  index,
  more: false,
})

type Option = Omit<OnePick, "kind" | "index" | "more" | "body"> & { why: string }

const fromOwn = (p: OwnPlan): Option => ({
  title: p.title,
  why: p.detail ? `${p.detail}. You planned it for today.` : "You planned it for today.",
  sourceType: "ENTRY",
  sourceId: p.title,
  topic: p.topic,
  minutes: 0,
  count: null,
  minimum: "",
  smaller: false,
  areaId: null,
  areaName: null,
})

const fromPick = (p: FreePick): Option => ({
  title: p.smaller && p.minimum ? p.minimum.replace(/\.$/, "") : p.title,
  why: p.why,
  sourceType: p.sourceType,
  sourceId: p.sourceId,
  topic: null,
  minutes: p.minutes,
  count: p.count,
  minimum: p.minimum,
  smaller: p.smaller,
  areaId: p.areaId,
  areaName: p.areaName,
})

const fromPerson = (p: { id: string; name: string; why: string }): Option => ({
  title: `Call ${p.name}?`,
  why: p.why,
  sourceType: "PERSON",
  sourceId: p.id,
  topic: null,
  minutes: 10,
  count: null,
  minimum: "",
  smaller: false,
  areaId: null,
  areaName: null,
})

/** The [index]th thing to offer for this energy, or rest when the list runs out. */
/**
 * Something started this morning and left open (MO4) comes first in the
 * evening, linked to the morning in its why. The rest keep their order.
 */
export const morningFirst = (picks: FreePick[], startedThisMorning: Set<string>): FreePick[] => {
  const i = picks.findIndex((p) => p.sourceType === "TASK" && startedThisMorning.has(p.sourceId))
  if (i < 0) return picks
  const p = picks[i]!
  return [{ ...p, why: "You started this one this morning; pick up where you stopped." }, ...picks.slice(0, i), ...picks.slice(i + 1)]
}

/**
 * Two goals on one night (GL9): when the first two picks are from different
 * areas, the one done less recently this week goes first, so they alternate.
 */
export const alternateAreas = (picks: FreePick[], lastDoneKey: Map<string, string>): FreePick[] => {
  if (picks.length < 2) return picks
  const [a, b] = picks as [FreePick, FreePick]
  if (!a.areaId || !b.areaId || a.areaId === b.areaId) return picks
  const ka = lastDoneKey.get(a.areaId) ?? ""
  const kb = lastDoneKey.get(b.areaId) ?? ""
  return kb < ka ? [b, a, ...picks.slice(2)] : picks
}

export const freePick = (o: { energy: Energy; own: OwnPlan[]; picks: FreePick[]; index: number; person?: { id: string; name: string; why: string } | null }): OnePick => {
  const own = o.own.map(fromOwn)
  const picks = o.picks.map(fromPick)
  // Low: the small things first (free.rules.ts already shrank the long ones).
  const list = o.energy === "LOW" ? [...picks.filter((p) => p.minutes <= 15), ...own, ...picks.filter((p) => p.minutes > 15)] : [...own, ...picks]
  // Someone not spoken to for a while: offered second, never as the default (PP2).
  if (o.person) list.splice(Math.min(1, list.length), 0, fromPerson(o.person))
  const i = Math.max(0, o.index)
  if (!list.length) return rest(o.energy === "LOW" ? "Rest tonight" : "Nothing is waiting", i)
  if (i >= list.length) return rest("That's everything for now", i)
  const { why, ...p } = list[i]!
  if (p.sourceType === "PERSON") return { ...p, kind: "PICK", body: why, index: i, more: i + 1 < list.length }
  const start = o.energy === "LOW" ? "Two minutes is enough, or rest." : o.energy === "GOOD" ? "Start for 2 minutes and see." : "Start for 2 minutes."
  return { ...p, kind: "PICK", body: `${why} ${start}`.trim(), index: i, more: i + 1 < list.length }
}
