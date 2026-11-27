// GET /now/free-pick: the free-time message's answer once the person says their energy.

import { dayPlans } from "../entry/when.service.js"
import { freeTimeService } from "./free.service.js"
import { freePick, type OnePick } from "./freepick.rules.js"
import { getClock, getDay } from "./now.service.js"
import { toMin } from "./now.rules.js"
import type { Energy } from "./free.rules.js"

export const freePickService = async (userId: string, o: { energy: Energy; index: number; at?: string }): Promise<OnePick> => {
  const c = await getClock(userId, o.at)
  const blocks = await getDay(userId, c.weekday)
  // The time left before their day ends; an hour when that isn't known.
  const end = blocks.length ? toMin(blocks[blocks.length - 1]!.end) : null
  const minutes = end !== null && end > c.nowMin ? Math.min(600, Math.max(15, end - c.nowMin)) : 60
  const [free, own] = await Promise.all([freeTimeService(userId, { minutes, energy: o.energy, place: "HOME", at: o.at }), dayPlans(userId, c.todayKey, true)])
  return freePick({ energy: o.energy, own: own.filter((p) => !p.time), picks: free.kind === "PICK" ? free.picks : [], index: o.index })
}
