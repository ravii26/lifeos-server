// The food log, for those who turn it on (food.rules.ts, FD4). The switch and
// the protein target are kept as entries (kind FOOD_ON, FOOD_TARGET), not in
// UserSettings.enabledModules, where an empty list means "every old module on".

import prisma from "../../lib/prisma.js"
import { dateFromKey } from "../../shared/utils/time.util.js"
import { recordActivity, type UndoPayload } from "../activity/activity.service.js"
import { keepHappened } from "../entry/record.service.js"
import { OTHER_TOPIC } from "../entry/entry.rules.js"
import { getClock } from "../now/now.service.js"
import { foodItems, foodReply, proteinHint, proteinOf, type FoodItem } from "./food.rules.js"

export const foodOn = async (userId: string): Promise<boolean> =>
  !!(await prisma.entry.findFirst({ where: { userId, kind: "FOOD_ON", archivedAt: null }, select: { id: true } }))

const target = async (userId: string): Promise<number | null> => {
  const t = await prisma.entry.findFirst({ where: { userId, kind: "FOOD_TARGET", archivedAt: null }, orderBy: { createdAt: "desc" }, select: { title: true } })
  const n = t ? Number(t.title) : NaN
  return Number.isFinite(n) && n > 0 ? n : null
}

/** Turn the log on or off, and set (or clear, with 0) the protein target. */
export const setFood = async (userId: string, o: { on?: boolean; target?: number | null }) => {
  if (o.on === true && !(await foodOn(userId))) {
    await prisma.entry.create({ data: { userId, kind: "FOOD_ON", title: "Food log", topic: OTHER_TOPIC } })
  }
  if (o.on === false) await prisma.entry.updateMany({ where: { userId, kind: "FOOD_ON", archivedAt: null }, data: { archivedAt: new Date() } })
  if (o.target !== undefined) {
    await prisma.entry.updateMany({ where: { userId, kind: "FOOD_TARGET", archivedAt: null }, data: { archivedAt: new Date() } })
    if (o.target && o.target >= 30 && o.target <= 300) {
      await prisma.entry.create({ data: { userId, kind: "FOOD_TARGET", title: String(Math.round(o.target)), topic: OTHER_TOPIC } })
    }
  }
  return foodToday(userId)
}

const parse = (detail: string | null): { grams: number; meal: string | null; items: FoodItem[] } => {
  try {
    const j = JSON.parse(detail ?? "{}") as { grams?: number; meal?: string | null; items?: FoodItem[] }
    return { grams: j.grams ?? 0, meal: j.meal ?? null, items: j.items ?? [] }
  } catch {
    return { grams: 0, meal: null, items: [] }
  }
}

/** Today's log, the rough protein, the target, and the evening hint when it applies. */
export const foodToday = async (userId: string) => {
  const c = await getClock(userId)
  const on = await foodOn(userId)
  if (!on) return { on: false, target: null, items: [], protein: 0, hint: null, usual: [] as string[] }
  // A festival, travel or any different day: food hints pause (DS4).
  const set = await prisma.userSettings.findUnique({ where: { userId }, select: { mode: true, modeUntil: true } })
  const different = !!set && set.mode !== "NORMAL" && (!set.modeUntil || set.modeUntil.getTime() >= dateFromKey(c.todayKey).getTime())
  const [rows, recent, goal] = await Promise.all([
    prisma.entry.findMany({ where: { userId, kind: "FOOD", archivedAt: null, date: dateFromKey(c.todayKey) }, orderBy: { createdAt: "asc" }, take: 40 }),
    prisma.entry.findMany({ where: { userId, kind: "FOOD", archivedAt: null }, orderBy: { createdAt: "desc" }, take: 40, select: { detail: true } }),
    target(userId),
  ])
  const items = rows.map((r) => ({ id: r.id, title: r.title, ...parse(r.detail) }))
  const protein = items.reduce((s, i) => s + i.grams, 0)
  // Foods they already eat with the most protein, for the hint.
  const usual = recent
    .flatMap((r) => parse(r.detail).items)
    .filter((i) => (i.grams ?? 0) >= 8)
    .sort((a, b) => (b.grams ?? 0) - (a.grams ?? 0))
    .map((i) => i.text.replace(/^\d+(?:\.\d+)?\s*|^(?:a|an|one|two|three)\s+/i, "").toLowerCase())
  return {
    on: true,
    target: goal,
    items: items.map((i) => ({ id: i.id, title: i.title, meal: i.meal, grams: i.grams })),
    protein,
    usual: [...new Set(usual)].slice(0, 3),
    hint: different ? null : proteinHint({ hour: Math.floor(c.nowMin / 60), today: protein, target: goal, usual }),
  }
}

/** "had 2 eggs and dal for lunch": kept for today, with Undo. */
export const logFood = async (userId: string, what: string, meal: string | null) => {
  const c = await getClock(userId)
  const items = foodItems(what)
  const grams = proteinOf(items)
  const row = await prisma.entry.create({
    data: { userId, kind: "FOOD", title: what.slice(0, 200), topic: OTHER_TOPIC, date: dateFromKey(c.todayKey), detail: JSON.stringify({ grams, meal, items }) },
  })
  // A named meal also stays today's meal ("what did I eat today?", the usual day), as before.
  const undo: UndoPayload[] = [{ kind: "REMOVE_ENTRY", entryId: row.id }]
  if (meal) {
    const kept = await keepHappened(userId, { title: `${meal.charAt(0).toUpperCase()}${meal.slice(1)}: ${what}`, dayOffset: 0, numbers: [] }, { quote: what, topic: "Food" })
    undo.push({ kind: "REMOVE_ENTRY", entryId: kept.id })
  }
  const ev = await recordActivity(userId, { type: "CREATED", itemType: "NOTE", itemId: row.id, title: `Food: ${what}`, source: "CHAT", undo: { kind: "MANY", items: undo } })
  const day = await foodToday(userId)
  return { id: row.id, activityId: ev?.id ?? undefined, reply: foodReply(items, day.protein, day.target) }
}
