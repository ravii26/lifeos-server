// GET /now/free-pick: the free-time message's answer once the person says their energy.

import prisma from "../../lib/prisma.js"
import { dayPlans } from "../entry/when.service.js"
import { alsoMoves, personToCall } from "../life/life.rules.js"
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
  const [free, own, people, areas] = await Promise.all([
    freeTimeService(userId, { minutes, energy: o.energy, place: "HOME", at: o.at }),
    dayPlans(userId, c.todayKey, true),
    prisma.allyNote.findMany({ where: { userId, collection: "People" }, select: { id: true, title: true, meta: true }, take: 200 }),
    prisma.area.findMany({ where: { userId, isActive: true }, select: { name: true, goals: { where: { status: "ACTIVE" }, select: { title: true } } } }),
  ])
  const person = personToCall(
    people.map((p) => {
      const last = Date.parse(String((p.meta as { lastContact?: string } | null)?.lastContact ?? ""))
      return { id: p.id, name: p.title, lastKey: Number.isNaN(last) ? null : new Date(last).toISOString().slice(0, 10) }
    }),
    c.todayKey,
  )
  // Their own planned things are already among the picks (loadCandidates); only
  // ones the free-time rules left out are added, so nothing shows twice.
  const picks = free.kind === "PICK" ? free.picks : []
  const shown = new Set(picks.filter((p) => p.sourceType === "ENTRY").map((p) => p.sourceId))
  const pick = freePick({ energy: o.energy, own: own.filter((p) => !p.time && !shown.has(p.title)), picks, index: o.index, person })
  if (pick.kind !== "PICK" || pick.sourceType === "PERSON") return pick
  // One action, several goals: said once, in the why.
  const also = alsoMoves(pick.title, pick.areaName ?? pick.topic, areas.map((a) => ({ name: a.name, goals: a.goals.map((g) => g.title) })))
  return also.length ? { ...pick, body: `${pick.body} Also moves ${also.join(" and ")}.` } : pick
}
