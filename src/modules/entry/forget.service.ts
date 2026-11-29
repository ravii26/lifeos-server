// "Delete my gym plan", "delete everything I gave you": what the person gave
// Ally can be removed by saying so, with one Undo. By code, never the AI.
// Deleting the account or all of their data is not done here (You does that).

import prisma from "../../lib/prisma.js"
import { recordActivity, type UndoPayload } from "../activity/activity.service.js"
import { forgetAsked, matching } from "./forget.rules.js"
import type { ChatAction, ChatResult } from "../assistant/assistant.chat.js"

export const forgetChat = async (userId: string, text: string): Promise<ChatResult | null> => {
  const asked = forgetAsked(text)
  if (!asked) return null

  const entries = await prisma.entry.findMany({
    where: { userId, archivedAt: null, kind: { in: ["PLAN", "LOOKUP"] } },
    select: { id: true, kind: true, topic: true, title: true, detail: true, sourceId: true },
    take: 2000,
  })
  const reply = (words: string, actions: ChatAction[] = []): ChatResult => ({ role: "ASSISTANT", reply: words, actions, usedAi: false })

  const gone = asked.all ? entries : matching(entries, asked.words)
  // Nothing of theirs by that name: the rest of Ally may know it (a goal, a habit, a note).
  if (!gone.length) return asked.all ? reply("There is nothing you gave me to delete.") : null

  // To-dos that came from the same words they gave go with them.
  const sources = [...new Set(gone.map((e) => e.sourceId).filter((s): s is string => !!s))]
  const emptied = sources.filter((s) => entries.filter((e) => e.sourceId === s).every((e) => gone.some((g) => g.id === e.id)))
  const todos = emptied.length
    ? await prisma.task.findMany({ where: { userId, archivedAt: null, sourceId: { in: emptied } }, select: { id: true } })
    : []

  const now = new Date()
  await prisma.entry.updateMany({ where: { userId, id: { in: gone.map((e) => e.id) } }, data: { archivedAt: now } })
  if (todos.length) await prisma.task.updateMany({ where: { userId, id: { in: todos.map((t) => t.id) } }, data: { archivedAt: now } })

  const undo: UndoPayload[] = [
    ...gone.map((e) => ({ kind: "RESTORE_ENTRY" as const, entryId: e.id })),
    ...todos.map((t) => ({ kind: "RESTORE_FIELDS" as const, model: "task" as const, id: t.id, prev: { archivedAt: null } })),
  ]
  const topics = [...new Set(gone.map((e) => e.topic))].slice(0, 3).join(", ")
  const count = gone.length + todos.length
  const said = `Deleted ${count} thing${count === 1 ? "" : "s"} you gave me${asked.all ? "" : ` (${topics})`}.`
  const ev = await recordActivity(userId, { type: "ARCHIVED", itemType: "NOTE", title: said, source: "CHAT", undo: { kind: "MANY", items: undo } })
  return reply(`${said} You can undo it.`, ev?.id ? [{ type: "ITEM_REMOVED", itemType: "NOTE", id: gone[0]!.id, title: topics, detail: "deleted", activityId: ev.id }] : [])
}
