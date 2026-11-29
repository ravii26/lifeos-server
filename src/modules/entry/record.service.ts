// Keeping what happened, and answering "last time?", for chat.

import prisma from "../../lib/prisma.js"
import { getUserNow } from "../../lib/rag.js"
import { meaningHits } from "../search/life-index.js"
import { dateFromKey } from "../../shared/utils/time.util.js"
import { recordActivity } from "../activity/activity.service.js"
import { OTHER_TOPIC, type NumberValue } from "./entry.rules.js"
import { followWhatYouDid } from "./plan.change.rules.js"
import { lastFor, newBest, recall, steady, recallAsk, recallReply, toldByCode, toldPlainly, toldShorthand, topicFor, STOPPED, type Past, type Told } from "./record.rules.js"

/** Parts of life they already have: what they gave before, then their areas. */
const topicsOf = async (userId: string): Promise<string[]> => {
  const [kept, areas] = await Promise.all([
    prisma.entry.findMany({ where: { userId, archivedAt: null }, distinct: ["topic"], select: { topic: true }, take: 100 }),
    prisma.area.findMany({ where: { userId, isActive: true }, select: { name: true } }),
  ])
  return [...kept.map((k) => k.topic), ...areas.map((a) => a.name)].filter((t) => t !== OTHER_TOPIC)
}

export const keepHappened = async (userId: string, told: Told, opts: { quote: string; topic?: string | null; day?: string | null; detail?: string | null } = { quote: "" }) => {
  const now = await getUserNow(userId)
  const day = opts.day ?? new Date(Date.parse(`${now.isoDate}T00:00:00Z`) + told.dayOffset * 86_400_000).toISOString().slice(0, 10)
  const topic = opts.topic || topicFor(told.title, await topicsOf(userId))
  const row = await prisma.entry.create({
    data: {
      userId,
      kind: "HAPPENED",
      topic,
      title: told.title,
      detail: opts.detail ?? null,
      date: dateFromKey(day),
      numbers: told.numbers.length ? (told.numbers as unknown as { value: number }[]) : undefined,
      quote: opts.quote.slice(0, 300) || null,
    },
  })
  const ev = await recordActivity(userId, { type: "LOGGED", itemType: "NOTE", itemId: row.id, title: told.title, source: "CHAT", undo: { kind: "REMOVE_ENTRY", entryId: row.id } })
  return { id: row.id, title: told.title, topic, activityId: ev?.id }
}

const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]

/** GY6: when what they did is a later day's plan this week, that day gets today's plan. The line said, or null. */
const followTheWeek = async (userId: string, did: string, topic: string) => {
  const today = (await getUserNow(userId)).isoDate
  const plans = await prisma.entry.findMany({ where: { userId, kind: "PLAN", archivedAt: null }, select: { title: true, detail: true, topic: true, days: true, time: true }, take: 500 })
  const f = followWhatYouDid({ today, plans, did, topic: topic === OTHER_TOPIC ? null : topic })
  if (!f) return null
  const row = await prisma.entry.create({ data: { userId, kind: "PLAN_SWAP", title: f.swap.title, detail: f.swap.detail, topic, date: dateFromKey(f.swap.date) } })
  await recordActivity(userId, { type: "UPDATED", itemType: "NOTE", itemId: row.id, title: `${f.planned} moves to ${WEEKDAY_NAMES[new Date(`${f.movedTo}T00:00:00Z`).getUTCDay()]}`, source: "CHAT", undo: { kind: "REMOVE_ENTRY", entryId: row.id } })
  return `${f.planned} moves to ${WEEKDAY_NAMES[new Date(`${f.movedTo}T00:00:00Z`).getUTCDay()]}, so the week follows what you did.`
}

/** "log …" in chat, or null. */
export const tellChat = async (userId: string, text: string) => {
  // "log …", or the same said plainly ("Raj paid 500").
  const told = toldByCode(text) ?? toldShorthand(text) ?? toldPlainly(text)
  if (!told) return null
  const kept = await keepHappened(userId, told, { quote: text })
  // Did something other than today's plan (GY6): the week follows what they did.
  const follow = told.dayOffset === 0 ? await followTheWeek(userId, kept.title, kept.topic).catch(() => null) : null
  return {
    role: "ASSISTANT" as const,
    reply: `Kept: ${kept.title}${kept.topic === OTHER_TOPIC ? "" : ` (${kept.topic})`}.${follow ? ` ${follow}` : ""}`,
    actions: [{ type: "RECORDED" as const, ...kept }],
    usedAi: false,
  }
}

/** "What did I do last time?" in chat, or null when there is nothing of theirs to answer from. */
export const recallChat = async (userId: string, text: string) => {
  const subject = recallAsk(text)
  if (!subject) return null
  const rows = await prisma.entry.findMany({
    where: { userId, kind: "HAPPENED", archivedAt: null },
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
    take: 500,
    select: { id: true, title: true, detail: true, topic: true, date: true, createdAt: true, numbers: true },
  })
  // Someone who has told Ally nothing yet: leave the question to the rest of chat.
  if (!rows.length) return null
  const past: (Past & { id: string })[] = rows.map((r) => ({ id: r.id, title: r.title, detail: r.detail, topic: r.topic, day: (r.date ?? r.createdAt).toISOString().slice(0, 10), numbers: (r.numbers as unknown as NumberValue[] | null) ?? [] }))
  const now = await getUserNow(userId)
  let found: Past[] = recall(subject, past)
  // No word in common ("legs" for "squats"): look by meaning, among what they told.
  if (!found.length && subject.length) {
    const hits = await meaningHits(userId, subject.join(" "), new Set(past.map((p) => `ENTRY:${p.id}`)), 3).catch(() => [])
    const byId = new Map(past.map((p) => [p.id, p]))
    found = hits.map((h) => byId.get(h.id)).filter((p): p is Past & { id: string } => !!p).sort((a, b) => b.day.localeCompare(a.day))
  }
  return { role: "ASSISTANT" as const, reply: recallReply(found, now.isoDate), actions: [], usedAi: false }
}

/**
 * For the doing-it screen: the last time they did [about] (what they told Ally,
 * or ticked done in the app) and where they stopped.
 */
export const lastForService = async (userId: string, about: string) => {
  const now = await getUserNow(userId)
  const [rows, done] = await Promise.all([
    prisma.entry.findMany({
      where: { userId, kind: "HAPPENED", archivedAt: null },
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      take: 500,
      select: { title: true, detail: true, topic: true, date: true, createdAt: true, numbers: true },
    }),
    // Ticked done in the app, under the same name.
    prisma.activityEvent.findFirst({
      where: { userId, type: { in: ["DONE", "MINIMUM"] }, undoneAt: null, title: { equals: about, mode: "insensitive" } },
      orderBy: { at: "desc" },
      select: { title: true, minutes: true, at: true },
    }),
  ])
  const past: Past[] = rows.map((r) => ({ title: r.title, detail: r.detail, topic: r.topic, day: (r.date ?? r.createdAt).toISOString().slice(0, 10), numbers: (r.numbers as unknown as NumberValue[] | null) ?? [] }))
  if (done?.title) past.push({ title: done.title, detail: done.minutes ? `${done.minutes} min` : null, topic: OTHER_TOPIC, day: done.at.toISOString().slice(0, 10), numbers: [] })
  past.sort((a, b) => b.day.localeCompare(a.day))
  return { ...lastFor(about, past, now.isoDate), steady: steady(about, past, now.isoDate) }
}

/** After keeping one more: a new best, when it is one. */
export const bestAfter = async (userId: string, title: string, numbers: NumberValue[], keptId: string): Promise<string | null> => {
  if (!numbers.length) return null
  const rows = await prisma.entry.findMany({
    where: { userId, kind: "HAPPENED", archivedAt: null, id: { not: keptId } },
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
    take: 500,
    select: { title: true, detail: true, topic: true, date: true, createdAt: true, numbers: true },
  })
  const past: Past[] = rows.map((r) => ({ title: r.title, detail: r.detail, topic: r.topic, day: (r.date ?? r.createdAt).toISOString().slice(0, 10), numbers: (r.numbers as unknown as NumberValue[] | null) ?? [] }))
  return newBest({ title, numbers }, past)
}

/** "Where I stopped", kept as something that happened, so next time starts there. */
export const keepStopped = (userId: string, about: string, note: string, topic?: string | null) =>
  keepHappened(userId, { title: about, dayOffset: 0, numbers: [] }, { quote: note, topic, detail: `${STOPPED}${note}` })
