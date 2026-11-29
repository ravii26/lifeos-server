// A routine change in one sentence: propose (nothing saved), then apply with one Undo.

import prisma from "../../lib/prisma.js"
import { getUserNow } from "../../lib/rag.js"
import { recordActivity, type UndoPayload } from "../activity/activity.service.js"
import { understand } from "../entry/entry.ai.js"
import { DAYS, type Item } from "../entry/entry.rules.js"
import { getClock, getDay, setScheduleService } from "../now/now.service.js"
import { dayFromBasics, toMin } from "../now/now.rules.js"
import { ValidationError } from "../../shared/utils/errors.util.js"
import { freeTimeLine, hhmm, isWakeOrSleep, routineCheck, routineTimes, weeklyMinutesOf } from "./routine.rules.js"
import { getAreasOverviewService } from "../area/area.overview.service.js"

const MIN = 24 * 60

/** Today's wake and lights out (past 24:00 after midnight), and the office, from the saved week. */
const currentDay = async (userId: string) => {
  const [c, ...days] = await Promise.all([getClock(userId), ...[0, 1, 2, 3, 4, 5, 6].map((w) => getDay(userId, w))])
  const today = days[c.weekday]!
  const officeDays = days.map((d, w) => (d.some((b) => b.block === "OFFICE") ? w : -1)).filter((w) => w >= 0)
  const office = days.flat().find((b) => b.block === "OFFICE")
  const end = today.length ? toMin(today[today.length - 1]!.end) : 23 * 60
  return {
    wake: today.length ? toMin(today[0]!.start) : 7 * 60,
    lightsOut: end < 12 * 60 ? end + MIN : end,
    officeDays,
    office: office ? { start: office.start, end: office.end } : null,
  }
}

export const proposeRoutine = async (userId: string, text: string) => {
  const now = await getUserNow(userId)
  const [read, cur] = await Promise.all([understand(text, now.isoDate, now.weekday), currentDay(userId)])
  // Planned things with a time or days; wake and lights out are the day itself.
  const items = read.items
    .filter((i) => (i.kind === "PLAN" || i.kind === "TODO") && (i.time || i.days.length) && !isWakeOrSleep(i.title))
    .map((i) => ({ title: i.title, time: i.time, days: i.days.length ? i.days : [...DAYS], topic: i.topic, quote: i.quote }))
  const times = routineTimes(text)
  if (!items.length && times.wake === null && times.lightsOut === null) {
    throw new ValidationError('Say the new day with times, for example "wake 6:00, walk 6:30, lights out 23:00".')
  }
  const check = routineCheck({ wake: times.wake, lightsOut: times.lightsOut, currentWake: cur.wake, currentLightsOut: cur.lightsOut, items: items.length })
  // Free time shrinking because of the new things (RC8): said once, here.
  const week = await getAreasOverviewService(userId).catch(() => null)
  const tight = week ? freeTimeLine({ added: weeklyMinutesOf(items), free: week.capacity.freeMinutes, needed: week.capacity.neededMinutes }) : null
  if (tight) check.lines.push(tight)
  return {
    wake: times.wake === null ? null : hhmm(times.wake),
    lightsOut: times.lightsOut === null ? null : hhmm(times.lightsOut),
    current: { wake: hhmm(cur.wake), lightsOut: hhmm(cur.lightsOut) },
    items: items.sort((a, b) => (a.time ?? "99:99").localeCompare(b.time ?? "99:99")),
    lines: check.lines,
    // What changes today, and where bedtime is heading when it moves in steps.
    today: { wake: hhmm(check.now.wake), lightsOut: hhmm(check.now.lightsOut) },
    target: check.target === null ? null : hhmm(check.target),
    byCode: read.byCode,
  }
}

/** "Use this": the planned things kept, today's times set (or the first step), one Undo. */
export const applyRoutine = async (userId: string, o: { text: string; items: Pick<Item, "title" | "time" | "days" | "topic" | "quote">[]; wake: string; lightsOut: string }) => {
  const cur = await currentDay(userId)
  const undo: UndoPayload[] = []
  const work = cur.office && cur.officeDays.length ? dayFromBasics({ wake: o.wake, sleep: o.lightsOut, office: cur.office }) : null
  const off = dayFromBasics({ wake: o.wake, sleep: o.lightsOut })
  if (!off || (cur.office && cur.officeDays.length && !work)) throw new ValidationError("Those times don't fit with your work hours. Change the wake time or lights out.")
  const officeDays = work ? cur.officeDays : []
  const otherDays = [0, 1, 2, 3, 4, 5, 6].filter((d) => !officeDays.includes(d))
  const ids: string[] = []
  if (officeDays.length) {
    const r = await setScheduleService(userId, officeDays, work)
    if (r?.activityId) ids.push(r.activityId)
  }
  if (otherDays.length) {
    const r = await setScheduleService(userId, otherDays, off)
    if (r?.activityId) ids.push(r.activityId)
  }
  // The schedule's own Undo payloads, folded into one.
  const events = await prisma.activityEvent.findMany({ where: { userId, id: { in: ids } }, select: { id: true, undo: true } })
  for (const e of events) if (e.undo) undo.push(e.undo as unknown as UndoPayload)

  if (o.items.length) {
    const given = await prisma.givenText.create({ data: { userId, text: o.text.slice(0, 24000) } })
    undo.push({ kind: "DELETE_GIVEN", sourceId: given.id })
    for (const i of o.items) {
      await prisma.entry.create({
        data: { userId, sourceId: given.id, kind: "PLAN", topic: i.topic || "Routine", title: i.title.slice(0, 200), days: i.days, time: i.time ?? null, quote: i.quote?.slice(0, 300) ?? null },
      })
    }
  }
  // The day's own events are folded into this one, so History shows one change with one Undo.
  if (ids.length) await prisma.activityEvent.deleteMany({ where: { userId, id: { in: ids } } })
  const ev = await recordActivity(userId, { type: "UPDATED", itemType: "DAY", title: "Your new day", source: "APP", undo: { kind: "MANY", items: undo } })
  return { message: o.items.length ? `Your new day is set, with ${o.items.length} planned thing${o.items.length === 1 ? "" : "s"}.` : "Your new day is set.", activityId: ev?.id ?? null }
}
