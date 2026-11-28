// Give Ally anything (ALLY.md: general memory, step 1).
// POST   /entries/understand — a few words or a document → items to check (nothing saved).
// POST   /entries/save       — the checked items, with the text as given and one Undo.
// GET    /entries            — what has been saved, by part of life.
// DELETE /entries/:id        — remove one, with Undo.
// GET    /entries/today      — today's planned things and the line about now.
// POST   /entries/done       — one of them was done: kept as something that happened, with Undo.
// GET    /entries/last       — for the doing-it screen: last time, and where they stopped.
// POST   /entries/stopped    — "where I stopped", kept for next time, with Undo.

import { Router } from "express"
import type { Request, Response } from "express"
import { z } from "zod"
import prisma from "../../lib/prisma.js"
import { getUserNow } from "../../lib/rag.js"
import { authenticate } from "../../shared/middleware/auth.middleware.js"
import { sendSuccess } from "../../shared/utils/response.util.js"
import { NotFoundError, ValidationError } from "../../shared/utils/errors.util.js"
import { dateFromKey } from "../../shared/utils/time.util.js"
import { hhmm } from "../task/task.schema.js"
import { recordActivity, type UndoPayload } from "../activity/activity.service.js"
import { understand } from "./entry.ai.js"
import { readFileText } from "./entry.file.js"
import { uploadSaveMedia } from "../../shared/middleware/upload.middleware.js"
import { bestAfter, keepHappened, keepStopped, lastForService } from "./record.service.js"
import { numbersWithUnits } from "./record.rules.js"
import { ownToday } from "./when.service.js"
import { DAYS, KINDS, MAX_ITEMS, MAX_TEXT, OTHER_TOPIC } from "./entry.rules.js"

const router = Router()
router.use(authenticate)

const parse = <T>(schema: z.ZodType<T>, value: unknown): T => {
  const r = schema.safeParse(value)
  if (!r.success) throw new ValidationError(r.error.issues[0]?.message ?? "Check what was sent.")
  return r.data
}

const text = z.string().trim().min(3, "Say or paste a little more.").max(MAX_TEXT, "That is too long for one go. Send it in two or three parts.")

router.post("/understand", async (req: Request, res: Response) => {
  const b = parse(z.object({ text }), req.body)
  const now = await getUserNow(req.user!.id)
  const got = await understand(b.text, now.isoDate, now.weekday)
  if (!got.items.length) throw new ValidationError("I couldn't find anything to keep in that.")
  sendSuccess(res, "Read", { items: got.items.slice(0, MAX_ITEMS), byCode: got.byCode, leftOut: Math.max(0, got.items.length - MAX_ITEMS) })
})

// A PDF or photo → its words, to check and edit before they are read. The file is not stored.
router.post("/read-file", uploadSaveMedia, async (req: Request, res: Response) => {
  if (!req.file) throw new ValidationError("Choose a PDF or a photo.")
  sendSuccess(res, "Read", await readFileText(req.file.buffer, req.file.mimetype))
})

const item = z.object({
  kind: z.enum(KINDS),
  topic: z.string().trim().max(60).nullish(),
  title: z.string().trim().min(1, "Every item needs a name.").max(200),
  detail: z.string().trim().max(1000).nullish(),
  days: z.array(z.enum(DAYS)).max(7).nullish(),
  time: hhmm.nullish(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish(),
  numbers: z.array(z.object({ label: z.string().max(60).nullish(), value: z.number(), unit: z.string().max(20).nullish() })).max(8).nullish(),
  quote: z.string().max(300).nullish(),
})

router.post("/save", async (req: Request, res: Response) => {
  const userId = req.user!.id
  const b = parse(z.object({ text, items: z.array(item).min(1, "There is nothing to save.").max(MAX_ITEMS) }), req.body)
  // An area of the same name gets its to-dos; Ally doesn't make areas by itself.
  const areas = await prisma.area.findMany({ where: { userId, isActive: true }, select: { id: true, name: true } })
  const areaId = (topic: string) => areas.find((a) => a.name.toLowerCase() === topic.toLowerCase())?.id ?? null

  const given = await prisma.givenText.create({ data: { userId, text: b.text } })
  const undo: UndoPayload[] = [{ kind: "DELETE_GIVEN", sourceId: given.id }]
  let entries = 0
  let todos = 0
  for (const i of b.items) {
    const topic = i.topic || OTHER_TOPIC
    if (i.kind === "TODO") {
      const t = await prisma.task.create({
        data: { userId, areaId: areaId(topic), title: i.title, description: i.detail ?? null, dueDate: i.date ? dateFromKey(i.date) : null, dueKind: i.date ? "BY" : null, source: "DUMP", sourceId: given.id },
      })
      undo.push({ kind: "ARCHIVE_TASK", taskId: t.id })
      todos++
      continue
    }
    await prisma.entry.create({
      data: {
        userId,
        sourceId: given.id,
        kind: i.kind,
        topic,
        title: i.title,
        detail: i.detail ?? null,
        days: i.kind === "PLAN" ? (i.days ?? []) : [],
        time: i.kind === "PLAN" ? (i.time ?? null) : null,
        date: i.date ? dateFromKey(i.date) : null,
        numbers: i.numbers?.length ? i.numbers : undefined,
        quote: i.quote ?? null,
      },
    })
    entries++
  }

  const ev = await recordActivity(userId, {
    type: "CREATED",
    itemType: "NOTE",
    title: `Saved ${entries + todos} thing${entries + todos === 1 ? "" : "s"} you gave`,
    source: "APP",
    undo: { kind: "MANY", items: undo },
  })
  sendSuccess(res, "Saved", { entries, todos, activityId: ev?.id ?? null }, 201)
})

router.get("/", async (req: Request, res: Response) => {
  const rows = await prisma.entry.findMany({
    where: { userId: req.user!.id, archivedAt: null },
    orderBy: [{ topic: "asc" }, { createdAt: "asc" }],
    take: 1000,
    select: { id: true, kind: true, topic: true, title: true, detail: true, days: true, time: true, date: true, numbers: true, createdAt: true },
  })
  sendSuccess(res, "Kept", { entries: rows.map((r) => ({ ...r, date: r.date ? r.date.toISOString().slice(0, 10) : null })) })
})

router.get("/today", async (req: Request, res: Response) => sendSuccess(res, "Today", await ownToday(req.user!.id)))

router.post("/done", async (req: Request, res: Response) => {
  const b = parse(z.object({ title: z.string().trim().min(1).max(200), topic: z.string().trim().max(60).nullish() }), req.body)
  const numbers = numbersWithUnits(b.title)
  const kept = await keepHappened(req.user!.id, { title: b.title, dayOffset: 0, numbers }, { quote: b.title, topic: b.topic })
  // "New best: 32.5 kg." when it is one; the app says it once.
  const best = await bestAfter(req.user!.id, b.title, numbers, kept.id).catch(() => null)
  sendSuccess(res, "Kept", { activityId: kept.activityId ?? null, best }, 201)
})

router.get("/last", async (req: Request, res: Response) => {
  const q = parse(z.object({ about: z.string().trim().min(1).max(200) }), req.query)
  sendSuccess(res, "Last time", await lastForService(req.user!.id, q.about))
})

router.post("/stopped", async (req: Request, res: Response) => {
  const b = parse(z.object({ about: z.string().trim().min(1).max(200), note: z.string().trim().min(1, "Say where you stopped.").max(300), topic: z.string().trim().max(60).nullish() }), req.body)
  const kept = await keepStopped(req.user!.id, b.about, b.note, b.topic)
  sendSuccess(res, "Kept", { activityId: kept.activityId ?? null }, 201)
})

router.delete("/:id", async (req: Request, res: Response) => {
  const userId = req.user!.id
  const found = await prisma.entry.findFirst({ where: { id: String(req.params.id), userId, archivedAt: null } })
  if (!found) throw new NotFoundError("That is already gone.")
  await prisma.entry.updateMany({ where: { id: found.id, userId }, data: { archivedAt: new Date() } })
  const ev = await recordActivity(userId, { type: "ARCHIVED", itemType: "NOTE", itemId: found.id, title: found.title, source: "APP", undo: { kind: "RESTORE_ENTRY", entryId: found.id } })
  sendSuccess(res, "Removed", { activityId: ev?.id ?? null })
})

export default router
