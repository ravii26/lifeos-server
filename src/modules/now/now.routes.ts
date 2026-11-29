import { Router } from "express"
import type { Request, Response } from "express"
import { z } from "zod"
import { authenticate } from "../../shared/middleware/auth.middleware.js"
import { sendSuccess } from "../../shared/utils/response.util.js"
import { mealNowService } from "./meal.service.js"
import { routineNowService } from "./routine.service.js"
import { watchLaterNowService } from "./later.service.js"
import { timerNowService } from "./timer.service.js"
import { errandsService } from "./errands.service.js"
import { applyRestartService } from "./restart.service.js"
import { countsTodayService } from "../log/log.overview.service.js"
import { NotFoundError, ValidationError } from "../../shared/utils/errors.util.js"
import {
  getNowService,
  getClock,
  getModeService,
  setModeService,
  getScheduleService,
  getDaySuggestionsService,
  setScheduleService,
  capacityTodayService,
  moveTasksToLaterService,
  markPrepDoneService,
} from "./now.service.js"
import { getPlanService, respondNowService, getStaleService, resolveStaleService } from "./plan.service.js"
import { applyAdviceService, respondProjectService, setBusyService } from "./brain.actions.js"
import { MODES, dayFromBasics } from "./now.rules.js"
import { getAgendaService, moveLeftToTomorrowService, setProactivityService } from "./agenda.service.js"
import { PROACTIVITY } from "./agenda.rules.js"
import { maybeRefreshHabitStages } from "../progress/progress.service.js"
import { decidePileService, getPileService, parkedListService, wakeParkedService } from "./pile.service.js"
import { dumpService } from "./dump.service.js"
import { freeTimeService } from "./free.service.js"
import { freePickService } from "./freepick.service.js"
import { keepHappened } from "../entry/record.service.js"
import { numbersWithUnits } from "../entry/record.rules.js"
import { applyPlannedModes } from "../area/area.planned.service.js"
import { ENERGIES, PLACES } from "./free.rules.js"

const router = Router()
router.use(authenticate)

const parse = <T extends z.ZodType>(schema: T, data: unknown): z.infer<T> => {
  const r = schema.safeParse(data)
  if (!r.success) throw new ValidationError(r.error.issues[0]?.message ?? "Invalid input")
  return r.data
}

const at = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/).optional()

// GET /now/free?minutes=45&energy=OKAY&place=HOME — "I've got time": the best use of a
// free window, one pick per area (the first is the suggestion, the rest are "Something else").
router.get("/free", async (req: Request, res: Response) => {
  const q = parse(
    z.object({
      minutes: z.coerce.number().int().min(5).max(600),
      energy: z.enum(ENERGIES).default("OKAY"),
      place: z.enum(PLACES).default("HOME"),
      at,
    }),
    req.query,
  )
  sendSuccess(res, "Free time", await freeTimeService(req.user!.id, q))
})

// GET /now?minutes=20 — the right thing for right now.
// GET /now/free-pick?energy=LOW&index=0 — the free-time message after "Low / Okay / Good":
// one thing with why; index walks "Something else"; past the end, rest.
router.get("/free-pick", async (req: Request, res: Response) => {
  const q = parse(z.object({ energy: z.enum(ENERGIES).default("OKAY"), index: z.coerce.number().int().min(0).max(50).default(0), at }), req.query)
  sendSuccess(res, "Free time", await freePickService(req.user!.id, q))
})

router.get("/", async (req: Request, res: Response) => {
  const q = parse(z.object({ minutes: z.coerce.number().int().positive().optional(), at, smallest: z.enum(["true", "false"]).optional() }), req.query)
  const clock = await getClock(req.user!.id, q.at)
  await applyPlannedModes(req.user!.id).catch(() => 0)
  await maybeRefreshHabitStages(req.user!.id, clock)
  await wakeParkedService(req.user!.id, clock.todayKey).catch(() => undefined)
  const [now, meal] = await Promise.all([
    getNowService(req.user!.id, { minutes: q.minutes, at: q.at, smallest: q.smallest === "true" }),
    mealNowService(req.user!.id, q.at).catch(() => null),
  ])
  const [routine, watchLater] = await Promise.all([
    routineNowService(req.user!.id, now.block).catch(() => null),
    watchLaterNowService(req.user!.id, { availableMinutes: now.availableMinutes, block: now.block, mode: now.mode }).catch(() => null),
  ])
  const [timer, counts] = await Promise.all([timerNowService(req.user!.id).catch(() => null), countsTodayService(req.user!.id).catch(() => [])])
  sendSuccess(res, "Right now", { ...now, meal, routine, watchLater, timer, counts })
})

// POST /now/prep/:habitId/done — the prep step is done for tonight.
router.post("/prep/:habitId/done", async (req: Request, res: Response) => {
  const event = await markPrepDoneService(req.user!.id, String(req.params.habitId))
  if (!event) throw new NotFoundError("Habit not found")
  sendSuccess(res, "Prep done", { activityId: event.id })
})

router.get("/mode", async (req: Request, res: Response) => sendSuccess(res, "Mode", await getModeService(req.user!.id)))
router.put("/mode", async (req: Request, res: Response) => {
  const b = parse(z.object({ mode: z.enum(MODES as [string, ...string[]]), until: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish() }), req.body)
  sendSuccess(res, "Mode set", await setModeService(req.user!.id, b.mode as (typeof MODES)[number], b.until ?? null))
})

router.get("/schedule", async (req: Request, res: Response) => sendSuccess(res, "Schedule", await getScheduleService(req.user!.id)))
router.put("/schedule", async (req: Request, res: Response) => {
  const b = parse(z.object({ weekdays: z.array(z.number().int().min(0).max(6)).min(1), blocks: z.array(z.unknown()).min(1) }), req.body)
  const out = await setScheduleService(req.user!.id, b.weekdays, b.blocks)
  if (!out) throw new ValidationError("Those blocks aren't valid. Use HH:mm times and known block names.")
  sendSuccess(res, "Schedule set", out)
})

// PUT /now/basics — first run: wake and sleep time, office days and hours.
// Builds the whole week from those answers so Ally stops guessing the day.
router.put("/basics", async (req: Request, res: Response) => {
  const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)
  const b = parse(
    z.object({
      wake: hhmm,
      sleep: hhmm,
      officeDays: z.array(z.number().int().min(0).max(6)).max(7).default([]),
      office: z.object({ start: hhmm, end: hhmm }).nullable().optional(),
    }),
    req.body,
  )
  const workDay = b.office && b.officeDays.length ? dayFromBasics({ wake: b.wake, sleep: b.sleep, office: b.office }) : null
  const offDay = dayFromBasics({ wake: b.wake, sleep: b.sleep })
  if ((b.office && b.officeDays.length && !workDay) || !offDay) {
    throw new ValidationError("Those times don't fit together. Office should start after you wake up and end before you sleep.")
  }
  const officeDays = workDay ? [...new Set(b.officeDays)] : []
  const otherDays = [0, 1, 2, 3, 4, 5, 6].filter((d) => !officeDays.includes(d))
  if (officeDays.length) await setScheduleService(req.user!.id, officeDays, workDay)
  if (otherDays.length) await setScheduleService(req.user!.id, otherDays, offDay)
  sendSuccess(res, "Day set", await getScheduleService(req.user!.id))
})

// GET /now/pile — everything on the list against the time there is in a week.
// GET /now/errands: open to-dos that name a place, grouped by it (WE4).
router.get("/errands", async (req: Request, res: Response) => sendSuccess(res, "Errands", await errandsService(req.user!.id)))

router.get("/pile", async (req: Request, res: Response) => sendSuccess(res, "Pile", await getPileService(req.user!.id)))

// POST /now/dump — "My head is full": split, save with one Undo, sort, time check.
router.post("/dump", async (req: Request, res: Response) => {
  const b = parse(z.object({ text: z.string().trim().min(3).max(4000) }), req.body)
  sendSuccess(res, "Dump sorted", await dumpService(req.user!.id, b.text), 201)
})

// GET /now/pile/parked — what is parked; undoing its activity brings it back.
router.get("/pile/parked", async (req: Request, res: Response) => sendSuccess(res, "Parked", await parkedListService(req.user!.id)))

// POST /now/pile/decide — park something until later, or let it go. Both can be undone.
router.post("/pile/decide", async (req: Request, res: Response) => {
  const b = parse(
    z.object({ sourceType: z.enum(["TASK", "HABIT", "PROJECT"]), sourceId: z.string(), decision: z.enum(["PARK", "LET_GO"]) }),
    req.body,
  )
  sendSuccess(res, "Decided", await decidePileService(req.user!.id, b))
})

// GET /now/capacity — what's planned for today against the free time left.
router.get("/capacity", async (req: Request, res: Response) => {
  const q = parse(z.object({ at }), req.query)
  sendSuccess(res, "Capacity", await capacityTodayService(req.user!.id, q.at))
})

// POST /now/move — take these to-dos off today (they keep existing, undated).
router.post("/move", async (req: Request, res: Response) => {
  const b = parse(z.object({ taskIds: z.array(z.string()).min(1).max(50) }), req.body)
  sendSuccess(res, "Moved", await moveTasksToLaterService(req.user!.id, b.taskIds))
})

// GET /now/plan — today by part of the day, this week, goals, habits.
router.get("/plan", async (req: Request, res: Response) => {
  const q = parse(z.object({ at }), req.query)
  const [plan, suggested] = await Promise.all([getPlanService(req.user!.id, q.at), getDaySuggestionsService(req.user!.id, q.at)])
  sendSuccess(res, "Plan", { ...plan, suggested })
})

// POST /now/respond — Done / Smaller (the minimum) / Not now, for the card on Now.
router.post("/respond", async (req: Request, res: Response) => {
  const b = parse(
    z.object({
      sourceType: z.enum(["TASK", "HABIT", "PROJECT", "ENTRY"]),
      sourceId: z.string(),
      action: z.enum(["DONE", "MINIMUM", "SKIP"]),
      reason: z.string().max(200).optional(),
      // A weekly-target session: how long it took, or how many.
      minutes: z.number().int().positive().max(600).optional(),
      count: z.number().int().positive().max(1000).optional(),
    }),
    req.body,
  )
  // One of their own planned things: done is kept as something that happened.
  if (b.sourceType === "ENTRY") {
    if (b.action !== "DONE") return sendSuccess(res, "Answered", { action: b.action, activityId: null })
    const kept = await keepHappened(req.user!.id, { title: b.sourceId, dayOffset: 0, numbers: numbersWithUnits(b.sourceId) }, { quote: b.sourceId })
    return sendSuccess(res, "Answered", { action: b.action, activityId: kept.activityId ?? null })
  }
  if (b.sourceType === "PROJECT") {
    sendSuccess(res, "Answered", await respondProjectService(req.user!.id, { projectId: b.sourceId, action: b.action, minutes: b.minutes, count: b.count, reason: b.reason }))
    return
  }
  sendSuccess(res, "Answered", await respondNowService(req.user!.id, { ...b, sourceType: b.sourceType }))
})

// POST /now/restart — after a gap: a light week for the plan and/or sessions moved to
// the time of day that didn't keep failing. Offered on Now, never done silently.
router.post("/restart", async (req: Request, res: Response) => {
  const b = parse(z.object({ lightWeek: z.boolean().optional(), switchTo: z.enum(["MORNING", "EVENING"]).optional() }), req.body)
  sendSuccess(res, "Restarted", await applyRestartService(req.user!.id, b))
})

// POST /now/advice — one of the advice buttons: smaller, tomorrow, weekend, let go.
router.post("/advice", async (req: Request, res: Response) => {
  const b = parse(
    z.object({
      sourceType: z.enum(["TASK", "HABIT", "PROJECT"]),
      sourceId: z.string(),
      choice: z.enum(["SMALLER", "TOMORROW", "WEEKEND", "LET_GO"]),
      reason: z.string().max(80).optional(), // "no time", "forgot": what got in the way
    }),
    req.body,
  )
  sendSuccess(res, "Done", await applyAdviceService(req.user!.id, b))
})

// PUT /now/busy — "in a meeting till 4" ({until:"16:00"}), or {until:null} to clear.
router.put("/busy", async (req: Request, res: Response) => {
  const b = parse(z.object({ until: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable() }), req.body)
  sendSuccess(res, "Busy", await setBusyService(req.user!.id, b.until))
})

// GET /now/stale — "still want these 5?" (to-dos untouched for 30 days).
router.get("/stale", async (req: Request, res: Response) => {
  const q = parse(z.object({ at }), req.query)
  sendSuccess(res, "Stale to-dos", await getStaleService(req.user!.id, q.at))
})
router.post("/stale/resolve", async (req: Request, res: Response) => {
  const b = parse(z.object({ keepIds: z.array(z.string()).max(50).default([]), letGoIds: z.array(z.string()).max(50).default([]) }), req.body)
  sendSuccess(res, "Answered", await resolveStaleService(req.user!.id, b))
})

// GET /now/agenda — what Ally says on its own today and tomorrow (things due
// and free time starting; agenda.rules.ts). The phone schedules these.
router.get("/agenda", async (req: Request, res: Response) => {
  const q = parse(z.object({ at }), req.query)
  sendSuccess(res, "Agenda", await getAgendaService(req.user!.id, q.at))
})

// PUT /now/proactivity — Normal / Quieter / Silent.
router.put("/proactivity", async (req: Request, res: Response) => {
  const b = parse(z.object({ level: z.enum(PROACTIVITY as [string, ...string[]]) }), req.body)
  sendSuccess(res, "Proactivity", await setProactivityService(req.user!.id, b.level as (typeof PROACTIVITY)[number]))
})

// POST /now/wrapup/move — move open to-dos to tomorrow (undoable). Kept for older app builds.
router.post("/wrapup/move", async (req: Request, res: Response) => {
  const q = parse(z.object({ at }), req.query)
  sendSuccess(res, "Moved", await moveLeftToTomorrowService(req.user!.id, q.at))
})

export default router
