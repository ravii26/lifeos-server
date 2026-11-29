// Loads what the time-aware rules need, answers "what now" in chat, and picks what the AI is shown.

import prisma from "../../lib/prisma.js"
import { dateFromKey } from "../../shared/utils/time.util.js"
import { getClock, getDay } from "../now/now.service.js"
import { recall, type Past } from "./record.rules.js"
import type { NumberValue } from "./entry.rules.js"
import type { PlanChange } from "./plan.change.rules.js"
import { addDays, asksNow, dayAsked, daysNamed, dayReply, plansFor, todayView, whatNow, type Plan, type When } from "./when.rules.js"

const dayOf = (d: Date) => d.toISOString().slice(0, 10)

const loadPlans = (userId: string): Promise<Plan[]> =>
  prisma.entry.findMany({ where: { userId, kind: "PLAN", archivedAt: null }, select: { title: true, detail: true, topic: true, days: true, time: true }, take: 500 })

/** This week's changes to their own plans: swaps and moves (plan.change.rules.ts). */
export const loadChanges = async (userId: string): Promise<PlanChange[]> => {
  const since = new Date(Date.now() - 8 * 86_400_000)
  const rows = await prisma.entry.findMany({
    where: { userId, kind: { in: ["PLAN_SWAP", "PLAN_MOVE"] }, archivedAt: null, date: { gte: since } },
    orderBy: { createdAt: "asc" },
    select: { kind: true, date: true, title: true, detail: true },
  })
  return rows.map((r) => ({ kind: r.kind as PlanChange["kind"], date: dayOf(r.date!), title: r.title, detail: r.detail }))
}

const loadPast = async (userId: string): Promise<Past[]> => {
  const rows = await prisma.entry.findMany({
    where: { userId, kind: "HAPPENED", archivedAt: null },
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
    take: 300,
    select: { title: true, detail: true, topic: true, date: true, createdAt: true, numbers: true },
  })
  return rows.map((r) => ({ title: r.title, detail: r.detail, topic: r.topic, day: dayOf(r.date ?? r.createdAt), numbers: (r.numbers as unknown as NumberValue[] | null) ?? [] }))
}

export const loadWhen = async (userId: string): Promise<When> => {
  const c = await getClock(userId)
  const [blocks, plans, past, tasks, changes] = await Promise.all([
    getDay(userId, c.weekday),
    loadPlans(userId),
    loadPast(userId),
    prisma.task.findMany({
      where: { userId, archivedAt: null, status: { in: ["TODO", "IN_PROGRESS"] }, dueDate: { lte: dateFromKey(addDays(c.todayKey, 8)) } },
      orderBy: { dueDate: "asc" },
      take: 100,
      select: { title: true, dueDate: true },
    }),
    loadChanges(userId),
  ])
  return { today: c.todayKey, nowMin: c.nowMin, blocks, plans, past, changes, due: tasks.filter((t) => t.dueDate).map((t) => ({ title: t.title, day: dayOf(t.dueDate!) })) }
}

/** One day's planned things, for the notifications. */
export const dayPlans = async (userId: string, date: string, isToday: boolean) => {
  const [plans, past, changes] = await Promise.all([loadPlans(userId), isToday ? loadPast(userId) : Promise.resolve([]), loadChanges(userId)])
  return plansFor({ today: isToday ? date : "", nowMin: 0, blocks: [], plans, past, due: [], changes }, date)
}

/** What Today shows from their own things. */
export const ownToday = async (userId: string) => todayView(await loadWhen(userId))

/** "What now?" or "what's on tomorrow?" from their own things, or null. */
export const whenChat = async (userId: string, text: string) => {
  const now = asksNow(text)
  if (!now && dayAsked(text, "2000-01-03") === null) return null
  const w = await loadWhen(userId)
  const reply = now ? whatNow(w) : dayReply(w, dayAsked(text, w.today)!)
  return reply ? { role: "ASSISTANT" as const, reply, actions: [], usedAi: false } : null
}

const SHOWN = 60

/** What the AI is shown for a message: nearby plans, what matches the words, and the latest records. */
export const keptFor = async (userId: string, message: string, today: string) => {
  const rows = await prisma.entry.findMany({
    where: { userId, archivedAt: null },
    orderBy: { createdAt: "desc" },
    take: 600,
    select: { kind: true, topic: true, title: true, detail: true, days: true, time: true, date: true, numbers: true },
  })
  if (!rows.length) return []
  const subject = message.toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter((w) => w.length > 2)
  const items = rows.map((r) => ({ kind: r.kind, topic: r.topic, title: r.title, detail: r.detail?.slice(0, 200) ?? null, days: r.days, time: r.time, date: r.date ? dayOf(r.date) : null, numbers: r.numbers }))
  const days = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"]
  const near = [...[today, addDays(today, 1)].map((d) => days[new Date(`${d}T00:00:00Z`).getUTCDay()]!), ...daysNamed(message)]
  const matches = new Set(recall(subject, items.map((i) => ({ title: i.title, detail: i.detail, topic: i.topic, day: "", numbers: [] }))).map((p) => p.title))
  const picked = new Set([
    ...(subject.length ? items.filter((i) => matches.has(i.title)).slice(0, 30) : []),
    ...items.filter((i) => i.kind === "PLAN" && i.days.some((d) => near.includes(d))),
    ...items.filter((i) => i.kind === "HAPPENED").slice(0, 15),
    ...items.filter((i) => i.kind === "LOOKUP"),
  ])
  return [...picked].slice(0, SHOWN)
}
