// GET /now/errands: open to-dos that name a place, grouped by it (errands.rules.ts, WE4).

import prisma from "../../lib/prisma.js"
import { dateFromKey } from "../../shared/utils/time.util.js"
import { getClock } from "./now.service.js"
import { errandsByPlace, worthACard } from "./errands.rules.js"

export const errandsService = async (userId: string) => {
  const c = await getClock(userId)
  // Open to-dos; one set for a later day ("ON" a date after today) waits for its day.
  const tasks = await prisma.task.findMany({
    where: {
      userId,
      archivedAt: null,
      status: { in: ["TODO", "IN_PROGRESS"] },
      NOT: { AND: [{ dueKind: "ON" }, { dueDate: { gt: dateFromKey(c.todayKey) } }] },
    },
    select: { id: true, title: true },
    orderBy: { createdAt: "asc" },
    take: 200,
  })
  const groups = errandsByPlace(tasks)
  return { groups: worthACard(groups) ? groups : [] }
}
