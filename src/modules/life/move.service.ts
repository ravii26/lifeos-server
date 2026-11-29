// A late morning (plan RC5): today's morning plans move to the evening, today
// only, so the evening still has them "as before". The phone asks for this when
// it sees a late wake (morning_shape.dart); once a day, with one Undo.

import prisma from "../../lib/prisma.js"
import { dateFromKey } from "../../shared/utils/time.util.js"
import { recordActivity, type UndoPayload } from "../activity/activity.service.js"
import { moveMorningToEvening } from "../entry/plan.change.rules.js"
import { getClock, getDay } from "../now/now.service.js"

export const moveMorningService = async (userId: string) => {
  const c = await getClock(userId)
  const day = dateFromKey(c.todayKey)
  const had = await prisma.entry.count({ where: { userId, kind: "PLAN_MOVE", archivedAt: null, date: day } })
  if (had) return { moved: [], message: null, activityId: null }
  const [plans, blocks] = await Promise.all([
    prisma.entry.findMany({ where: { userId, kind: "PLAN", archivedAt: null }, select: { title: true, detail: true, topic: true, days: true, time: true }, take: 500 }),
    getDay(userId, c.weekday),
  ])
  const evening = blocks.find((b) => b.block === "EVENING")?.start ?? "18:30"
  const moves = moveMorningToEvening(plans, c.todayKey, evening)
  if (!moves.length) return { moved: [], message: null, activityId: null }
  const undo: UndoPayload[] = []
  for (const m of moves) {
    const row = await prisma.entry.create({ data: { userId, kind: "PLAN_MOVE", title: m.title, detail: m.detail, topic: "Other", date: day } })
    undo.push({ kind: "REMOVE_ENTRY", entryId: row.id })
  }
  const first = moves[0]!
  const ev = await recordActivity(userId, { type: "UPDATED", itemType: "DAY", title: `${first.title} moves to ${first.detail} today`, source: "SYSTEM", undo: { kind: "MANY", items: undo } })
  return {
    moved: moves.map((m) => ({ title: m.title, at: m.detail })),
    message: `${first.title} moves to ${first.detail} today${moves.length > 1 ? `, and ${moves.length - 1} more after it` : ""}.`,
    activityId: ev?.id ?? null,
  }
}
