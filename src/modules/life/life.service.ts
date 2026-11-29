// Your life on one page (GET /life) and everything that changes it. Rules in life.rules.ts.

import prisma from "../../lib/prisma.js"
import { getUserNow } from "../../lib/rag.js"
import { dateFromKey, utcDayKey } from "../../shared/utils/time.util.js"
import { recordActivity, type UndoPayload } from "../activity/activity.service.js"
import { getAreasOverviewService } from "../area/area.overview.service.js"
import { weekStartKey } from "../area/area.overview.rules.js"
import { doneMinutes } from "../week/week.service.js"
import { dayPlans } from "../entry/when.service.js"
import { getClock } from "../now/now.service.js"
import { dayWords } from "../entry/record.rules.js"
import { NotFoundError, ValidationError } from "../../shared/utils/errors.util.js"
import { OTHER_TOPIC } from "../entry/entry.rules.js"
import {
  addDays,
  daysBetween,
  fading,
  ideaDue,
  lighterWeek,
  lookAgainKey,
  rareLine,
  rarelyHappens,
  ruleForToday,
  stillWant,
  tryLine,
  tryReady,
  type HabitIn,
  type LifeKind,
} from "./life.rules.js"

const dayOf = (d: Date) => d.toISOString().slice(0, 10)
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

const lifeRows = (userId: string, kinds: LifeKind[]) =>
  prisma.entry.findMany({
    where: { userId, kind: { in: kinds }, archivedAt: null },
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
    take: 300,
    select: { id: true, kind: true, title: true, detail: true, topic: true, date: true, createdAt: true },
  })

const MEANT_DAYS = { MON: 1, TUE: 2, WED: 3, THU: 4, FRI: 5, SAT: 6, SUN: 0 } as Record<string, number>

/** Days a routine was meant for in the [days] days up to today (56 by default). */
const meantDays = (h: { frequency: string; specificDays: string[]; weeklyTarget: number | null }, todayKey: string, days = 56): number => {
  if (h.frequency === "WEEKLY") return Math.round(((h.weeklyTarget ?? 1) * days) / 7)
  if (h.frequency !== "CUSTOM") return days
  const wanted = new Set(h.specificDays.map((d) => MEANT_DAYS[d.slice(0, 3).toUpperCase()]))
  let n = 0
  for (let i = 0; i < days; i++) if (wanted.has(dateFromKey(addDays(todayKey, -i)).getUTCDay())) n++
  return n
}

export const lifeView = async (userId: string) => {
  const c = await getClock(userId)
  const today = c.todayKey
  const since = dateFromKey(addDays(today, -56))
  const [overview, rows, goals, habits, plansToday, dueToday, askedRare] = await Promise.all([
    getAreasOverviewService(userId, c.now),
    lifeRows(userId, ["VISION", "TRY", "RULE", "IDEA", "WIN"]),
    prisma.goal.findMany({
      where: { userId, status: "ACTIVE", parentId: null, OR: [{ kind: null }, { kind: { notIn: ["TASTES", "MILESTONE"] } }] },
      select: { id: true, title: true, areaId: true, createdAt: true, updatedAt: true },
    }),
    prisma.habit.findMany({
      where: { userId, isActive: true, isLimit: false },
      select: { id: true, title: true, reminderTime: true, createdAt: true, frequency: true, specificDays: true, weeklyTarget: true, logs: { where: { completed: true, date: { gte: since } }, select: { date: true } } },
    }),
    dayPlans(userId, today, true),
    prisma.task.findMany({ where: { userId, archivedAt: null, status: { in: ["TODO", "IN_PROGRESS"] }, dueDate: dateFromKey(today) }, select: { title: true }, take: 30 }),
    prisma.entry.findMany({ where: { userId, kind: "RARE_ASKED" }, select: { title: true }, take: 200 }),
  ])

  const area = new Map(overview.areas.map((a) => [a.id, a]))
  const vision = rows.find((r) => r.kind === "VISION")
  const trying = rows
    .filter((r) => r.kind === "TRY")
    .map((r) => {
      const start = dayOf(r.date ?? r.createdAt)
      return { id: r.id, title: r.title, topic: r.topic, from: r.detail, line: tryLine(r.title, start, today), ready: tryReady(start, today) }
    })
  const ideas = rows
    .filter((r) => r.kind === "IDEA")
    .map((r) => {
      const look = r.date ? dayOf(r.date) : null
      return { id: r.id, title: r.title, topic: r.topic, lookAgain: look, due: ideaDue(look, today), when: look ? capital(dayWords(look, today)) : null }
    })
    .sort((a, b) => Number(b.due) - Number(a.due))

  const habitIn: HabitIn[] = habits.map((h) => ({
    id: h.id,
    title: h.title,
    createdKey: dayOf(h.createdAt),
    hasReminder: !!h.reminderTime,
    meantDays: meantDays(h, today),
    doneDays: new Set(h.logs.map((l) => utcDayKey(l.date))).size,
  }))

  // Last week, for the lighter-week offer.
  const thisMonday = weekStartKey(today)
  const lastWeek = await doneMinutes(userId, c.tz, addDays(thisMonday, -7), addDays(thisMonday, -1))
  const lastWeekMinutes = (id: string) => [...(lastWeek.get(id)?.values() ?? [])].reduce((s, m) => s + m, 0)
  const lighter = lighterWeek(
    overview.areas.filter((a) => a.mode === "PUSH").map((a) => ({ id: a.id, name: a.name, weeklyMinutes: a.weeklyMinutes, lastWeekMinutes: lastWeekMinutes(a.id) })),
    c.weekday,
  )

  return {
    vision: vision ? { id: vision.id, text: vision.detail ?? vision.title } : null,
    areas: overview.areas.map((a) => ({ id: a.id, name: a.name, mode: a.mode, status: a.status, progressLine: a.progressLine, latest: a.latest, value: a.value })),
    trying,
    rules: rows.filter((r) => r.kind === "RULE").map((r) => ({ id: r.id, title: r.title, topic: r.topic })),
    // One of their rules that meets today's plans, shown quietly (LN8).
    ruleToday: ruleForToday(
      rows.filter((r) => r.kind === "RULE").map((r) => ({ title: r.title, topic: r.topic })),
      [...plansToday.map((p) => `${p.title} ${p.topic}`), ...dueToday.map((t) => t.title)],
    ),
    ideas,
    wins: rows
      .filter((r) => r.kind === "WIN")
      .slice(0, 12)
      .map((r) => ({ id: r.id, title: r.title, topic: r.topic, when: capital(dayWords(dayOf(r.date ?? r.createdAt), today)) })),
    stillWant: stillWant(
      goals
        .filter((g) => g.areaId && area.has(g.areaId) && area.get(g.areaId)!.mode !== "REST")
        .map((g) => ({ id: g.id, title: g.title, areaName: area.get(g.areaId!)!.name, sinceKey: dayOf(g.updatedAt > g.createdAt ? g.updatedAt : g.createdAt), lastDoneKey: area.get(g.areaId!)!.lastKey })),
      today,
    ).map((g) => ({ id: g.id, title: g.title, areaName: g.areaName })),
    fading: fading(habitIn, today).map((h) => ({ id: h.id, title: h.title })),
    // A routine added lately that has found little room (RC7): asked once.
    rare: rarelyHappens(
      habits.map((h) => {
        const age = Math.max(1, daysBetween(dayOf(h.createdAt), today))
        return { id: h.id, title: h.title, createdKey: dayOf(h.createdAt), meantDays: meantDays(h, today, Math.min(age, 56)), doneDays: new Set(h.logs.map((l) => utcDayKey(l.date))).size }
      }),
      today,
      new Set(askedRare.map((r) => r.title)),
    ).map((h) => ({ id: h.id, title: h.title, line: rareLine(h.title) })),
    lighter,
  }
}

/* ---- changes, each with Undo ---- */

const keep = async (userId: string, kind: LifeKind, title: string, o: { topic?: string | null; detail?: string | null; date?: string | null; label: string }) => {
  const row = await prisma.entry.create({
    data: { userId, kind, title: title.slice(0, 200), topic: o.topic?.trim() || OTHER_TOPIC, detail: o.detail ?? null, date: o.date ? dateFromKey(o.date) : null },
  })
  const ev = await recordActivity(userId, { type: "CREATED", itemType: "NOTE", itemId: row.id, title: `${o.label}: ${title}`, source: "APP", undo: { kind: "REMOVE_ENTRY", entryId: row.id } })
  return { id: row.id, activityId: ev?.id ?? null }
}

const todayOf = async (userId: string) => (await getUserNow(userId)).isoDate

export const setVision = async (userId: string, text: string) => {
  const was = await prisma.entry.findFirst({ where: { userId, kind: "VISION", archivedAt: null } })
  if (!was) return keep(userId, "VISION", text.slice(0, 200), { detail: text, label: "Your picture" })
  await prisma.entry.update({ where: { id: was.id }, data: { title: text.slice(0, 200), detail: text } })
  const ev = await recordActivity(userId, { type: "UPDATED", itemType: "NOTE", itemId: was.id, title: "Your picture", source: "APP", undo: { kind: "RESTORE_FIELDS", model: "entry", id: was.id, prev: { title: was.title, detail: was.detail } } })
  return { id: was.id, activityId: ev?.id ?? null }
}

export const startTry = async (userId: string, title: string, from?: string | null, topic?: string | null) =>
  keep(userId, "TRY", title, { topic, detail: from?.slice(0, 1000) ?? null, date: await todayOf(userId), label: "Trying" })

export const keepRule = async (userId: string, title: string, topic?: string | null) => keep(userId, "RULE", title, { topic, label: "Your rule" })

export const keepWin = async (userId: string, title: string, topic?: string | null) => keep(userId, "WIN", title, { topic, date: await todayOf(userId), label: "A win" })

export const parkIdea = async (userId: string, title: string, topic?: string | null, when?: string | null) => {
  const today = await todayOf(userId)
  const look = lookAgainKey(`${when ?? ""} ${title}`, today)
  const kept = await keep(userId, "IDEA", title, { topic, date: look, label: "Idea parked" })
  return { ...kept, lookAgain: look, when: dayWords(look, today) }
}

const owned = async (userId: string, id: string, kinds: LifeKind[]) => {
  const e = await prisma.entry.findFirst({ where: { id, userId, kind: { in: kinds }, archivedAt: null } })
  if (!e) throw new NotFoundError("That is already gone.")
  return e
}

/** Day 7 (or any day): keep it as a rule, change it and start the week again, or drop it. */
export const decideTry = async (userId: string, id: string, choice: "KEEP" | "CHANGE" | "DROP", title?: string | null) => {
  const e = await owned(userId, id, ["TRY"])
  const prev = { kind: e.kind, title: e.title, date: e.date ? e.date.toISOString() : null }
  let data: { kind?: string; title?: string; date?: Date }
  let message: string
  if (choice === "KEEP") {
    data = { kind: "RULE" }
    message = `Kept as one of your rules: ${e.title}.`
  } else if (choice === "CHANGE") {
    const t = title?.trim()
    if (!t) throw new ValidationError("Say how you'd change it.")
    data = { title: t.slice(0, 200), date: dateFromKey(await todayOf(userId)) }
    message = `Trying the new version for a week: ${t}.`
  } else {
    data = { kind: "TRIED" }
    message = "Dropped. Kept as tried, so it isn't suggested again."
  }
  await prisma.entry.update({ where: { id: e.id }, data })
  const ev = await recordActivity(userId, { type: "UPDATED", itemType: "NOTE", itemId: e.id, title: message, source: "APP", undo: { kind: "RESTORE_FIELDS", model: "entry", id: e.id, prev } })
  return { message, activityId: ev?.id ?? null }
}

/** An idea whose day came: keep it parked a month more, make it a step, or let it go. */
export const ideaAction = async (userId: string, id: string, action: "LATER" | "STEP" | "LET_GO") => {
  const e = await owned(userId, id, ["IDEA"])
  const today = await todayOf(userId)
  if (action === "STEP") {
    const t = await prisma.task.create({ data: { userId, title: e.title, source: "DUMP" } })
    await prisma.entry.update({ where: { id: e.id }, data: { archivedAt: new Date() } })
    const ev = await recordActivity(userId, {
      type: "CREATED",
      itemType: "TASK",
      itemId: t.id,
      title: e.title,
      source: "APP",
      undo: { kind: "MANY", items: [{ kind: "ARCHIVE_TASK", taskId: t.id }, { kind: "RESTORE_ENTRY", entryId: e.id }] },
    })
    return { message: `Made it a step: ${e.title}.`, activityId: ev?.id ?? null }
  }
  if (action === "LET_GO") {
    await prisma.entry.update({ where: { id: e.id }, data: { archivedAt: new Date() } })
    const ev = await recordActivity(userId, { type: "ARCHIVED", itemType: "NOTE", itemId: e.id, title: e.title, source: "APP", undo: { kind: "RESTORE_ENTRY", entryId: e.id } })
    return { message: `Let go of ${e.title}.`, activityId: ev?.id ?? null }
  }
  const look = addDays(today, 30)
  await prisma.entry.update({ where: { id: e.id }, data: { date: dateFromKey(look) } })
  const ev = await recordActivity(userId, { type: "UPDATED", itemType: "NOTE", itemId: e.id, title: e.title, source: "APP", undo: { kind: "RESTORE_FIELDS", model: "entry", id: e.id, prev: { date: e.date ? e.date.toISOString() : null } } })
  return { message: `Parked again until ${dayWords(look, today)}.`, activityId: ev?.id ?? null }
}

/** "Still want this?": keep it (asked again only after another quiet stretch), rest its area, or let the goal go. */
export const stillWantAnswer = async (userId: string, goalId: string, choice: "KEEP" | "REST" | "LET_GO") => {
  const g = await prisma.goal.findFirst({ where: { id: goalId, userId }, select: { id: true, title: true, status: true, areaId: true } })
  if (!g) throw new NotFoundError("That goal is gone.")
  if (choice === "KEEP") {
    // The question counts from updatedAt, so it isn't asked again for a while.
    await prisma.goal.update({ where: { id: g.id }, data: { updatedAt: new Date() } })
    return { message: `Kept: ${g.title}.`, activityId: null }
  }
  if (choice === "REST" && g.areaId) {
    const a = await prisma.area.findFirst({ where: { id: g.areaId, userId }, select: { id: true, name: true, tier: true } })
    if (!a) throw new NotFoundError("That area is gone.")
    await prisma.area.update({ where: { id: a.id }, data: { tier: "LATER" } })
    const ev = await recordActivity(userId, { type: "UPDATED", itemType: "SETTING", itemId: a.id, title: `${a.name} is resting`, source: "APP", undo: { kind: "RESTORE_FIELDS", model: "area", id: a.id, prev: { tier: a.tier } } })
    return { message: `${a.name} is resting. Nothing is lost.`, activityId: ev?.id ?? null }
  }
  await prisma.goal.update({ where: { id: g.id }, data: { status: "ABANDONED" } })
  const ev = await recordActivity(userId, { type: "ARCHIVED", itemType: "PROJECT", itemId: g.id, title: g.title, source: "APP", undo: { kind: "RESTORE_FIELDS", model: "goal", id: g.id, prev: { status: g.status } } })
  return { message: `Let go of ${g.title}. It stays in your history.`, activityId: ev?.id ?? null }
}

/** A new routine that found little room (RC7): keep it (never asked again) or let it go, with Undo. */
export const rareAnswer = async (userId: string, habitId: string, choice: "KEEP" | "LET_GO") => {
  const h = await prisma.habit.findFirst({ where: { id: habitId, userId }, select: { id: true, title: true, isActive: true } })
  if (!h) throw new NotFoundError("That routine is gone.")
  await prisma.entry.create({ data: { userId, kind: "RARE_ASKED", title: h.id, topic: OTHER_TOPIC } })
  if (choice === "KEEP") return { message: `Kept: ${h.title}. It stays as it is.`, activityId: null }
  await prisma.habit.update({ where: { id: h.id }, data: { isActive: false } })
  const ev = await recordActivity(userId, { type: "ARCHIVED", itemType: "HABIT", itemId: h.id, title: h.title, source: "APP", undo: { kind: "RESTORE_FIELDS", model: "habit", id: h.id, prev: { isActive: h.isActive } } })
  return { message: `Let go of ${h.title} for now. Add it again any time.`, activityId: ev?.id ?? null }
}

/** A routine that runs by itself: stop its reminder (it stays a routine). */
export const fadeHabit = async (userId: string, habitId: string) => {
  const h = await prisma.habit.findFirst({ where: { id: habitId, userId }, select: { id: true, title: true, reminderTime: true } })
  if (!h) throw new NotFoundError("That routine is gone.")
  await prisma.habit.update({ where: { id: h.id }, data: { reminderTime: null } })
  const ev = await recordActivity(userId, { type: "UPDATED", itemType: "HABIT", itemId: h.id, title: `${h.title}: no more reminders`, source: "APP", undo: { kind: "RESTORE_FIELDS", model: "habit", id: h.id, prev: { reminderTime: h.reminderTime } } })
  return { message: `${h.title} runs on its own now. No more reminders for it.`, activityId: ev?.id ?? null }
}

/** Yes to a lighter week: each planned area a bit less, one Undo. */
export const applyLighter = async (userId: string) => {
  const view = await lifeView(userId)
  if (!view.lighter) throw new ValidationError("This week is already set.")
  const undo: UndoPayload[] = []
  for (const ch of view.lighter.changes) {
    await prisma.area.updateMany({ where: { id: ch.id, userId }, data: { weeklyMinutes: ch.to } })
    undo.push({ kind: "RESTORE_FIELDS", model: "area", id: ch.id, prev: { weeklyMinutes: ch.from } })
  }
  const ev = await recordActivity(userId, { type: "UPDATED", itemType: "SETTING", title: "A lighter week", source: "APP", undo: { kind: "MANY", items: undo } })
  return { message: "This week asks a bit less. Change it back on any area, or with Undo.", activityId: ev?.id ?? null }
}
