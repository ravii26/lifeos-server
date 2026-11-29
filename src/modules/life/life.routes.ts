// Your life on one page.
// GET  /life                     — vision, areas, trying, rules, ideas, wins, and what to ask once
// PUT  /life/vision              — their picture, in their words
// POST /life/try/propose         — up to three things to try from what they give (nothing saved)
// POST /life/try                 — start trying one for a week
// POST /life/try/:id/decide      — KEEP (one of their rules) | CHANGE | DROP
// POST /life/rule                — a rule of theirs, said directly
// POST /life/idea                — park an idea, with a day to look again
// POST /life/idea/:id            — LATER | STEP | LET_GO
// POST /life/win                 — something they were glad they did
// POST /life/still-want/:goalId  — KEEP | REST | LET_GO
// POST /life/rare/:habitId       — a new routine that found little room: KEEP | LET_GO
// POST /life/fade/:habitId       — a routine that runs by itself: no more reminders
// POST /life/lighter             — yes to a lighter week
// POST /life/routine/propose      — a new day in one sentence: what it would be, honestly (nothing saved)
// POST /life/routine/apply        — "Use this": the day (or its first step) and the planned things, one Undo
// Every change returns an Undo id.

import { Router } from "express"
import type { Request, Response } from "express"
import { z } from "zod"
import { authenticate } from "../../shared/middleware/auth.middleware.js"
import { sendSuccess } from "../../shared/utils/response.util.js"
import { ValidationError } from "../../shared/utils/errors.util.js"
import { proposeTries } from "./life.ai.js"
import { applyRoutine, proposeRoutine } from "./routine.service.js"
import { DAYS } from "../entry/entry.rules.js"
import { foodToday, setFood } from "./food.service.js"
import { restChosen } from "./rest.service.js"
import { moveMorningService } from "./move.service.js"
import { applyLighter, decideTry, fadeHabit, ideaAction, rareAnswer, keepRule, keepWin, lifeView, parkIdea, setVision, startTry, stillWantAnswer } from "./life.service.js"

const router = Router()
router.use(authenticate)

const parse = <T>(schema: z.ZodType<T>, value: unknown): T => {
  const r = schema.safeParse(value)
  if (!r.success) throw new ValidationError(r.error.issues[0]?.message ?? "Check what was sent.")
  return r.data
}

const title = z.string().trim().min(2, "Say a little more.").max(200)
const topic = z.string().trim().max(60).nullish()

router.get("/", async (req: Request, res: Response) => sendSuccess(res, "Your life", await lifeView(req.user!.id)))

router.put("/vision", async (req: Request, res: Response) => {
  const b = parse(z.object({ text: z.string().trim().min(3, "Say a little more.").max(2000) }), req.body)
  sendSuccess(res, "Kept", await setVision(req.user!.id, b.text))
})

router.post("/try/propose", async (req: Request, res: Response) => {
  const b = parse(z.object({ text: z.string().trim().min(8, "Say or paste a little more.").max(8000) }), req.body)
  const got = await proposeTries(b.text)
  if (!got.tries.length) throw new ValidationError("I couldn't find something to try in that. Write it in your own words.")
  sendSuccess(res, "Things to try", got)
})

router.post("/try", async (req: Request, res: Response) => {
  const b = parse(z.object({ title, from: z.string().max(1000).nullish(), topic }), req.body)
  sendSuccess(res, "Trying", await startTry(req.user!.id, b.title, b.from, b.topic), 201)
})

router.post("/try/:id/decide", async (req: Request, res: Response) => {
  const b = parse(z.object({ choice: z.enum(["KEEP", "CHANGE", "DROP"]), title: z.string().trim().max(200).nullish() }), req.body)
  sendSuccess(res, "Decided", await decideTry(req.user!.id, String(req.params.id), b.choice, b.title))
})

router.post("/rule", async (req: Request, res: Response) => {
  const b = parse(z.object({ title, topic }), req.body)
  sendSuccess(res, "Kept", await keepRule(req.user!.id, b.title, b.topic), 201)
})

router.post("/idea", async (req: Request, res: Response) => {
  const b = parse(z.object({ title, topic, when: z.string().max(60).nullish() }), req.body)
  sendSuccess(res, "Parked", await parkIdea(req.user!.id, b.title, b.topic, b.when), 201)
})

router.post("/idea/:id", async (req: Request, res: Response) => {
  const b = parse(z.object({ action: z.enum(["LATER", "STEP", "LET_GO"]) }), req.body)
  sendSuccess(res, "Done", await ideaAction(req.user!.id, String(req.params.id), b.action))
})

router.post("/win", async (req: Request, res: Response) => {
  const b = parse(z.object({ title, topic }), req.body)
  sendSuccess(res, "Kept", await keepWin(req.user!.id, b.title, b.topic), 201)
})

router.post("/still-want/:goalId", async (req: Request, res: Response) => {
  const b = parse(z.object({ choice: z.enum(["KEEP", "REST", "LET_GO"]) }), req.body)
  sendSuccess(res, "Done", await stillWantAnswer(req.user!.id, String(req.params.goalId), b.choice))
})

// POST /life/move-morning — a late wake: this morning's plans move to the evening, today only (RC5)
router.post("/move-morning", async (req: Request, res: Response) => sendSuccess(res, "Moved", await moveMorningService(req.user!.id)))

// POST /life/rest — "Rest" chosen in free time: kept once a day, so the week story counts it (GY12)
router.post("/rest", async (req: Request, res: Response) => sendSuccess(res, "Rest", await restChosen(req.user!.id)))

// GET /life/food — today's food log (only when turned on); PUT /life/food { on?, target? }
router.get("/food", async (req: Request, res: Response) => sendSuccess(res, "Food", await foodToday(req.user!.id)))
router.put("/food", async (req: Request, res: Response) => {
  const b = z.object({ on: z.boolean().optional(), target: z.number().int().min(0).max(300).nullable().optional() }).parse(req.body ?? {})
  sendSuccess(res, "Food", await setFood(req.user!.id, b))
})

router.post("/rare/:habitId", async (req: Request, res: Response) => {
  const choice = req.body?.choice === "LET_GO" ? "LET_GO" : "KEEP"
  sendSuccess(res, "Done", await rareAnswer(req.user!.id, String(req.params.habitId), choice))
})

router.post("/fade/:habitId", async (req: Request, res: Response) => sendSuccess(res, "Done", await fadeHabit(req.user!.id, String(req.params.habitId))))

router.post("/routine/propose", async (req: Request, res: Response) => {
  const b = parse(z.object({ text: z.string().trim().min(6, "Say the new day with its times.").max(4000) }), req.body)
  sendSuccess(res, "Your new day", await proposeRoutine(req.user!.id, b.text))
})

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)
router.post("/routine/apply", async (req: Request, res: Response) => {
  const b = parse(
    z.object({
      text: z.string().trim().min(1).max(4000),
      wake: hhmm,
      lightsOut: hhmm,
      items: z.array(z.object({ title: z.string().trim().min(1).max(200), time: hhmm.nullish(), days: z.array(z.enum(DAYS)).max(7), topic: z.string().max(60).nullish(), quote: z.string().max(300).nullish() })).max(30),
    }),
    req.body,
  )
  sendSuccess(res, "Set", await applyRoutine(req.user!.id, { ...b, items: b.items.map((i) => ({ ...i, time: i.time ?? null, topic: i.topic ?? "Routine", quote: i.quote ?? "" })) }))
})

router.post("/lighter", async (req: Request, res: Response) => sendSuccess(res, "Done", await applyLighter(req.user!.id)))

export default router
