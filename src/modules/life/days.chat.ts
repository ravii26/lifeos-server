// Acts on days.rules.ts: big days, pause everything, waiting on, never suggest,
// comparing. Code only, no AI, each with Undo where something is kept.

import prisma from "../../lib/prisma.js"
import { getUserNow } from "../../lib/rag.js"
import { dateFromKey } from "../../shared/utils/time.util.js"
import { recordActivity } from "../activity/activity.service.js"
import { dayWords } from "../entry/record.rules.js"
import { OTHER_TOPIC } from "../entry/entry.rules.js"
import { setProactivityService } from "../now/agenda.service.js"
import { addDays } from "./life.rules.js"
import { cantSleepReply, comparingReply, daysSaid, hikeReply, investReply, outdoorThing, rainReply, WAIT_DAYS, waitingTitle } from "./days.rules.js"
import { createMilestones } from "../milestone/milestone.service.js"
import { foodOn, logFood, setFood } from "./food.service.js"
import { workChat } from "./work.chat.js"
import { foodSaid, targetSaid } from "./food.rules.js"
import { callReply, momentSaid, peopleToCall } from "./moments.rules.js"
import { setModeService } from "../now/now.service.js"
import { setBusyService } from "../now/brain.actions.js"
import type { UndoPayload } from "../activity/activity.service.js"

const said = (reply: string, actions: { type: "RECORDED"; id: string; title: string; topic: string; activityId?: string }[] = []) => ({
  role: "ASSISTANT" as const,
  reply,
  actions,
  usedAi: false,
})

const keepEntry = async (userId: string, kind: string, title: string, label: string, o: { date?: string | null; detail?: string | null } = {}) => {
  const row = await prisma.entry.create({ data: { userId, kind, title: title.slice(0, 200), topic: OTHER_TOPIC, detail: o.detail ?? null, date: o.date ? dateFromKey(o.date) : null } })
  const ev = await recordActivity(userId, { type: "CREATED", itemType: "NOTE", itemId: row.id, title: `${label}: ${title}`, source: "APP", undo: { kind: "REMOVE_ENTRY", entryId: row.id } })
  return { type: "RECORDED" as const, id: row.id, title, topic: OTHER_TOPIC, activityId: ev?.id ?? undefined }
}

/** Their "never suggest" words, for the candidate list (now.service.ts). */
export const neverWords = async (userId: string): Promise<string[]> =>
  (await prisma.entry.findMany({ where: { userId, kind: "NEVER", archivedAt: null }, select: { title: true }, take: 100 })).map((e) => e.title)

/** Today's big day, if they named one. */
/** True when they said it is raining today (MO6). */
export const rainyToday = async (userId: string, dayKey: string): Promise<boolean> =>
  !!(await prisma.entry.findFirst({ where: { userId, kind: "RAIN", archivedAt: null, date: dateFromKey(dayKey) }, select: { id: true } }))

export const bigDayOn = async (userId: string, dayKey: string): Promise<string | null> =>
  (await prisma.entry.findFirst({ where: { userId, kind: "BIGDAY", archivedAt: null, date: dateFromKey(dayKey) }, orderBy: { createdAt: "desc" }, select: { title: true } }))?.title ?? null

const FOOD_ON = /^(?:please\s+)?(?:start|turn\s+on|switch\s+on|enable)\s+(?:logging\s+(?:my\s+)?food|(?:the\s+)?food\s+log(?:ging)?)[.!]?$/i
const FOOD_OFF = /^(?:please\s+)?(?:stop|turn\s+off|switch\s+off|disable)\s+(?:logging\s+(?:my\s+)?food|(?:the\s+)?food\s+log(?:ging)?)[.!]?$/i

/** The food log in Talk: on and off for anyone; meals and a target only once it's on. */
const foodChat = async (userId: string, text: string) => {
  const t = text.trim()
  if (FOOD_ON.test(t)) {
    await setFood(userId, { on: true })
    return said('Food log is on. Say what you ate, like "had 2 eggs and dal for lunch". Tap Food today on Now to set a protein target or turn it off.')
  }
  if (FOOD_OFF.test(t)) {
    await setFood(userId, { on: false })
    return said("Food log is off. Nothing about food will come up.")
  }
  if (!(await foodOn(userId))) return null
  const goal = targetSaid(t)
  if (goal) {
    await setFood(userId, { target: goal })
    return said(`Protein target: ${goal} g a day. If an evening looks short, one quiet line on Now, never a message.`)
  }
  const f = foodSaid(t)
  if (!f) return null
  const r = await logFood(userId, f.what, f.meal)
  return said(r.reply, [{ type: "RECORDED", id: r.id, title: f.what, topic: OTHER_TOPIC, activityId: r.activityId }])
}

/** Different days, feelings and life changes in a sentence (moments.rules.ts). */
const momentsChat = async (userId: string, text: string, today: string) => {
  const m = momentSaid(text, today)
  if (!m) return null
  const actions: { type: "RECORDED"; id: string; title: string; topic: string; activityId?: string }[] = []
  if (m.people) {
    const rows = await prisma.allyNote.findMany({ where: { userId, collection: "People" }, select: { title: true, meta: true }, take: 200 })
    const people = peopleToCall(
      rows.map((p) => {
        const last = Date.parse(String((p.meta as { lastContact?: string } | null)?.lastContact ?? ""))
        return { name: p.title, lastKey: Number.isNaN(last) ? null : new Date(last).toISOString().slice(0, 10) }
      }),
      today,
    )
    const kind = m.kind === "LONELY" || m.kind === "LONELY_NEW_CITY" ? m.kind : "WHO_TO_CALL"
    return { role: "FRIEND" as const, reply: callReply(kind, people), actions: [], usedAi: false }
  }
  if (m.event) {
    // Kept, and asked about once a week before (CP9); a family day is a quiet day (PP6).
    const e = m.event
    const title = `Get ready for ${e.title.charAt(0).toLowerCase()}${e.title.slice(1)}?`
    const t = await prisma.task.create({ data: { userId, title, dueDate: dateFromKey(e.readyKey), dueKind: "ON", sizeMinutes: 10 } })
    const undo: UndoPayload[] = [{ kind: "ARCHIVE_TASK", taskId: t.id }]
    if (e.family) {
      const day = await prisma.entry.create({ data: { userId, kind: "BIGDAY", title: e.title.slice(0, 200), topic: OTHER_TOPIC, date: dateFromKey(e.dayKey) } })
      undo.push({ kind: "REMOVE_ENTRY", entryId: day.id })
    }
    const ev = await recordActivity(userId, { type: "CREATED", itemType: "TASK", itemId: t.id, title: e.title, source: "CHAT", undo: { kind: "MANY", items: undo } })
    return said(m.reply, [{ type: "RECORDED", id: t.id, title: e.title, topic: OTHER_TOPIC, activityId: ev?.id ?? undefined }])
  }
  if (m.routine) {
    const area = await prisma.area.findFirst({ where: { userId, isActive: true, name: { contains: "money", mode: "insensitive" } }, select: { id: true } })
      ?? (await prisma.area.findFirst({ where: { userId, isActive: true }, orderBy: { order: "asc" }, select: { id: true } }))
    if (!area) return said(`${m.reply} Add an area first (Life → Add an area), then say it again and it becomes a weekly routine.`)
    const h = await prisma.habit.create({ data: { userId, areaId: area.id, title: m.routine.title, frequency: "WEEKLY", weeklyTarget: m.routine.weekly, targetMinutes: 10, timeBlock: "EVENING" } })
    const ev = await recordActivity(userId, { type: "CREATED", itemType: "HABIT", itemId: h.id, title: h.title, source: "CHAT", undo: { kind: "RESTORE_FIELDS", model: "habit", id: h.id, prev: { isActive: false } } })
    return said(m.reply, [{ type: "RECORDED", id: h.id, title: h.title, topic: OTHER_TOPIC, activityId: ev?.id ?? undefined }])
  }
  if (m.target) {
    // The plan updates and its milestones stay (GL10): only the words of the goal change.
    const from = m.target.from.toLowerCase()
    const goals = await prisma.goal.findMany({ where: { userId, status: "ACTIVE", parentId: null }, select: { id: true, title: true } })
    const hit = goals.filter((g) => g.title.toLowerCase().includes(from))
    if (hit.length !== 1) return null // not clear which goal: the rest of chat answers
    const g = hit[0]!
    const i = g.title.toLowerCase().indexOf(from)
    const next = `${g.title.slice(0, i)}${m.target.to}${g.title.slice(i + from.length)}`
    await prisma.goal.update({ where: { id: g.id }, data: { title: next } })
    const ev = await recordActivity(userId, { type: "UPDATED", itemType: "PROJECT", itemId: g.id, title: next, source: "CHAT", undo: { kind: "RESTORE_FIELDS", model: "goal", id: g.id, prev: { title: g.title } } })
    return said(`Updated: ${next}. Its milestones and what you've done stay as they are.`, [{ type: "RECORDED", id: g.id, title: next, topic: OTHER_TOPIC, activityId: ev?.id ?? undefined }])
  }
  if (m.mode && m.untilKey) {
    const r = await setModeService(userId, m.mode, m.untilKey, "CHAT")
    actions.push({ type: "RECORDED", id: `mode-${m.kind}`, title: `${m.mode.toLowerCase()} until ${m.untilKey}`, topic: OTHER_TOPIC, activityId: r.activityId })
  }
  if (m.quietUntil) {
    const r = await setBusyService(userId, m.quietUntil, "CHAT").catch(() => null)
    if (r && "activityId" in r) actions.push({ type: "RECORDED", id: `quiet-${m.kind}`, title: `Quiet until ${m.quietUntil}`, topic: OTHER_TOPIC, activityId: (r as { activityId?: string }).activityId })
  }
  if (m.win) actions.push(await keepEntry(userId, "WIN", m.win, "A win"))
  // A festival is remembered for ten days, so a number that rises is met calmly (FD7).
  if (m.kind === "FESTIVAL") await prisma.entry.create({ data: { userId, kind: "FESTIVAL", title: "Festival", topic: OTHER_TOPIC, date: dateFromKey(m.untilKey ?? today) } })
  for (const title of m.steps ?? []) {
    const t = await prisma.task.create({ data: { userId, title, sizeMinutes: 15 } })
    const ev = await recordActivity(userId, { type: "CREATED", itemType: "TASK", itemId: t.id, title, source: "CHAT", undo: { kind: "ARCHIVE_TASK", taskId: t.id } })
    actions.push({ type: "RECORDED", id: t.id, title, topic: OTHER_TOPIC, activityId: ev?.id ?? undefined })
  }
  const feeling = ["LONELY", "FRUSTRATED", "GUILT", "HEART", "JOB_LOSS", "NEW_RELATIONSHIP"].includes(m.kind)
  return { role: feeling ? ("FRIEND" as const) : ("ASSISTANT" as const), reply: m.reply, actions, usedAi: false }
}

export const daysChat = async (userId: string, text: string) => {
  const food = await foodChat(userId, text)
  if (food) return food
  const work = await workChat(userId, text)
  if (work) return work
  const today = (await getUserNow(userId)).isoDate
  const s = daysSaid(text, today)
  if (!s) return momentsChat(userId, text, today)

  if (s.kind === "PAUSE") {
    const set = await prisma.userSettings.findUnique({ where: { userId }, select: { proactivity: true } })
    const prev = set?.proactivity ?? "NORMAL"
    if (prev !== "SILENT") {
      await prisma.entry.create({ data: { userId, kind: "PAUSED", title: "Paused", topic: OTHER_TOPIC, detail: prev, date: dateFromKey(today) } })
      await setProactivityService(userId, "SILENT")
    }
    return said("Paused. Nothing from me until you say \"I'm back\". Only reminders you set yourself still come. Take care of what matters.")
  }

  if (s.kind === "BACK") {
    const paused = await prisma.entry.findFirst({ where: { userId, kind: "PAUSED", archivedAt: null }, orderBy: { createdAt: "desc" } })
    if (!paused) return null // not a pause they asked for: let the rest of chat answer
    await prisma.entry.updateMany({ where: { userId, kind: "PAUSED", archivedAt: null }, data: { archivedAt: new Date() } })
    const level = paused.detail === "QUIETER" ? "QUIETER" : "NORMAL"
    await setProactivityService(userId, level)
    return said("Welcome back. I'll start gently: nothing to catch up on, just today.")
  }

  if (s.kind === "BIGDAY") {
    const kept = await keepEntry(userId, "BIGDAY", s.title, "A big day", { date: s.dayKey })
    const when = dayWords(s.dayKey, today)
    return said(`Noted: ${s.title}. ${when.charAt(0).toUpperCase() + when.slice(1)}, I'll only say that in the morning and stay quiet otherwise. Your own reminders still come.`, [kept])
  }

  if (s.kind === "WAITING") {
    const due = addDays(today, WAIT_DAYS)
    const title = waitingTitle(s.title)
    const t = await prisma.task.create({ data: { userId, title, dueDate: dateFromKey(due), dueKind: "ON", sizeMinutes: 5 } })
    const ev = await recordActivity(userId, { type: "CREATED", itemType: "TASK", itemId: t.id, title, source: "CHAT", undo: { kind: "ARCHIVE_TASK", taskId: t.id } })
    return said(`Noted. If nothing has come by ${dayWords(due, today)}, I'll bring it back then, once.`, [
      { type: "RECORDED", id: t.id, title, topic: OTHER_TOPIC, activityId: ev?.id ?? undefined },
    ])
  }

  if (s.kind === "NEVER") {
    const kept = await keepEntry(userId, "NEVER", s.title, "Never suggest")
    return said(`Okay. I won't suggest ${s.title} again. Say "you can suggest ${s.title}" if that changes.`, [kept])
  }

  if (s.kind === "ALLOW") {
    const rows = await prisma.entry.findMany({ where: { userId, kind: "NEVER", archivedAt: null }, select: { id: true, title: true } })
    const plain = (x: string) => x.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()
    const hit = rows.filter((r) => plain(r.title) === plain(s.title))
    if (!hit.length) return said(`${s.title} was never off the list, so it can come up as usual.`)
    await prisma.entry.updateMany({ where: { userId, id: { in: hit.map((h) => h.id) } }, data: { archivedAt: new Date() } })
    return said(`Okay, ${s.title} can come up again.`)
  }

  if (s.kind === "RAIN") {
    // Today's outdoor things come as an indoor version (now.service.ts reads the entry).
    const [tasks, habits] = await Promise.all([
      prisma.task.findMany({
        where: { userId, archivedAt: null, status: { in: ["TODO", "IN_PROGRESS"] }, OR: [{ dueDate: dateFromKey(today) }, { dueDate: null }] },
        select: { title: true },
        take: 60,
      }),
      prisma.habit.findMany({ where: { userId, isActive: true }, select: { title: true }, take: 40 }),
    ])
    const outdoor = [...new Set([...habits, ...tasks].map((x) => x.title).filter(outdoorThing))]
    const had = await prisma.entry.findFirst({ where: { userId, kind: "RAIN", archivedAt: null, date: dateFromKey(today) } })
    if (!had) await prisma.entry.create({ data: { userId, kind: "RAIN", title: "Rain", topic: OTHER_TOPIC, date: dateFromKey(today) } })
    return said(rainReply(outdoor))
  }

  if (s.kind === "INVEST") return { role: "FRIEND" as const, reply: investReply(), actions: [], usedAi: false }
  if (s.kind === "CANT_SLEEP") return { role: "FRIEND" as const, reply: cantSleepReply(), actions: [], usedAi: false }

  if (s.kind === "HIKE") {
    const kept = await keepEntry(userId, "WIN", "A salary hike", "A win")
    return { role: "FRIEND" as const, reply: hikeReply(), actions: [kept], usedAi: false }
  }

  if (s.kind === "COURSE") {
    // The course becomes a goal in the area it belongs to: one named in it,
    // else a learning or work area, else their first active one.
    const areas = await prisma.area.findMany({ where: { userId, isActive: true }, orderBy: { order: "asc" }, select: { id: true, name: true } })
    if (!areas.length) return said(`Noted: ${s.title}. Add an area for it first (Life → Add an area), then tell me again and its sections become milestones.`)
    const low = s.title.toLowerCase()
    const area =
      areas.find((a) => low.includes(a.name.toLowerCase())) ??
      areas.find((a) => /learn|study|skill|career|work|growth|mind/i.test(a.name)) ??
      areas[0]!
    const goal = await prisma.goal.create({ data: { userId, areaId: area.id, title: s.title.slice(0, 120), status: "ACTIVE", activatedAt: new Date() } })
    const undo: UndoPayload[] = [{ kind: "RESTORE_FIELDS", model: "goal", id: goal.id, prev: { status: "ABANDONED" } }]
    if (s.sections.length >= 2) undo.push(...(await createMilestones(userId, { id: goal.id, areaId: area.id }, s.sections, false)).undo)
    const ev = await recordActivity(userId, {
      type: "CREATED",
      itemType: "MILESTONE",
      itemId: goal.id,
      title: s.sections.length >= 2 ? `${s.title}: ${s.sections.length} sections as milestones` : s.title,
      source: "CHAT",
      undo: { kind: "MANY", items: undo },
    })
    const action = { type: "RECORDED" as const, id: goal.id, title: s.title, topic: area.name, activityId: ev?.id ?? undefined }
    return said(
      s.sections.length >= 2
        ? `${s.title} is a goal in ${area.name}, with its ${s.sections.length} sections as milestones, in order. The first is "${s.sections[0]}".`
        : `${s.title} is a goal in ${area.name}. Send me its sections (the contents list, or a photo of it in Give) and each becomes a milestone.`,
      [action],
    )
  }

  // Comparing: what's theirs lately, from wins they kept and things they finished.
  const since = new Date(Date.now() - 21 * 86_400_000)
  const [wins, done] = await Promise.all([
    prisma.entry.findMany({ where: { userId, kind: "WIN", archivedAt: null, createdAt: { gte: since } }, orderBy: { createdAt: "desc" }, take: 3, select: { title: true } }),
    prisma.activityEvent.findMany({
      where: { userId, type: { in: ["DONE", "LOGGED"] }, undoneAt: null, source: { not: "SYSTEM" }, at: { gte: since } },
      orderBy: { at: "desc" },
      take: 10,
      select: { title: true },
    }),
  ])
  return { role: "FRIEND" as const, reply: comparingReply([...wins.map((w) => w.title), ...done.map((d) => d.title ?? "")]), actions: [], usedAi: false }
}
