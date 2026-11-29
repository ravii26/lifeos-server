// "Rest" chosen in free time (plan GY12): kept once a day as an entry, so the
// week story can say it, as rest that counts. Nothing else changes.

import prisma from "../../lib/prisma.js"
import { dateFromKey } from "../../shared/utils/time.util.js"
import { OTHER_TOPIC } from "../entry/entry.rules.js"
import { getClock } from "../now/now.service.js"

export const restChosen = async (userId: string) => {
  const c = await getClock(userId)
  const day = dateFromKey(c.todayKey)
  const had = await prisma.entry.findFirst({ where: { userId, kind: "REST", archivedAt: null, date: day }, select: { id: true } })
  if (!had) await prisma.entry.create({ data: { userId, kind: "REST", title: "Rest", topic: OTHER_TOPIC, date: day } })
  return { message: "Rest counts too." }
}
