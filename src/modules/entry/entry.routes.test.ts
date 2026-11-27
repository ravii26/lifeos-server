// The routes with the database and the AI replaced: what is written, scoped to the person, with Undo.
import express from "express"
import request from "supertest"
import { beforeEach, describe, expect, it, vi } from "vitest"

const db = vi.hoisted(() => ({
  area: { findMany: vi.fn() },
  givenText: { create: vi.fn() },
  entry: { create: vi.fn(), findMany: vi.fn(), findFirst: vi.fn(), updateMany: vi.fn() },
  task: { create: vi.fn() },
}))
const record = vi.hoisted(() => vi.fn())
const read = vi.hoisted(() => vi.fn())

vi.mock("../../lib/prisma.js", () => ({ default: db }))
vi.mock("../../lib/rag.js", () => ({ getUserNow: async () => ({ isoDate: "2026-11-27", weekday: "Friday" }) }))
vi.mock("../../shared/middleware/auth.middleware.js", () => ({
  authenticate: (req: { user?: { id: string } }, _res: unknown, next: () => void) => {
    req.user = { id: "u1" }
    next()
  },
}))
vi.mock("../activity/activity.service.js", () => ({ recordActivity: record }))
vi.mock("./entry.ai.js", () => ({ understand: read }))

const { default: routes } = await import("./entry.routes.js")
const { errorMiddleware } = await import("../../shared/middleware/error.middleware.js")

const app = express()
app.use(express.json())
app.use("/entries", routes)
app.use(errorMiddleware)

beforeEach(() => {
  vi.clearAllMocks()
  db.area.findMany.mockResolvedValue([{ id: "a1", name: "Shop" }])
  db.givenText.create.mockResolvedValue({ id: "g1" })
  db.entry.create.mockResolvedValue({ id: "e1" })
  db.task.create.mockResolvedValue({ id: "t1" })
  record.mockResolvedValue({ id: "act1" })
})

const text = "Sana owes 1200. Order rice bags by Saturday."

describe("POST /entries/understand", () => {
  it("returns what was read and saves nothing", async () => {
    read.mockResolvedValue({ items: [{ kind: "LOOKUP", title: "Sana owes 1200" }], byCode: false })
    const res = await request(app).post("/entries/understand").send({ text })
    expect(res.status).toBe(200)
    expect(res.body.data.items).toHaveLength(1)
    expect(read).toHaveBeenCalledWith(text, "2026-11-27", "Friday")
    expect(db.givenText.create).not.toHaveBeenCalled()
  })

  it("says so when there is too little or too much", async () => {
    expect((await request(app).post("/entries/understand").send({ text: "a" })).status).toBe(422)
    expect((await request(app).post("/entries/understand").send({ text: "x".repeat(24001) })).status).toBe(422)
    read.mockResolvedValue({ items: [], byCode: true })
    expect((await request(app).post("/entries/understand").send({ text })).status).toBe(422)
  })
})

describe("POST /entries/save", () => {
  it("keeps the text, makes a to-do an ordinary task, and one Undo for all of it", async () => {
    const res = await request(app)
      .post("/entries/save")
      .send({
        text,
        items: [
          { kind: "LOOKUP", topic: "Shop", title: "Sana owes 1200", numbers: [{ value: 1200 }], days: ["MON"] },
          { kind: "TODO", topic: "shop", title: "Order rice bags", date: "2026-11-28" },
        ],
      })
    expect(res.status).toBe(201)
    expect(res.body.data).toEqual({ entries: 1, todos: 1, activityId: "act1" })
    expect(db.givenText.create).toHaveBeenCalledWith({ data: { userId: "u1", text } })
    expect(db.entry.create.mock.calls[0][0].data).toMatchObject({ userId: "u1", sourceId: "g1", kind: "LOOKUP", days: [] })
    expect(db.task.create.mock.calls[0][0].data).toMatchObject({ userId: "u1", areaId: "a1", title: "Order rice bags", dueKind: "BY", sourceId: "g1" })
    expect(record.mock.calls[0][1].undo).toEqual({ kind: "MANY", items: [{ kind: "DELETE_GIVEN", sourceId: "g1" }, { kind: "ARCHIVE_TASK", taskId: "t1" }] })
  })

  it("refuses an item it does not understand", async () => {
    expect((await request(app).post("/entries/save").send({ text, items: [{ kind: "ADVICE", title: "x" }] })).status).toBe(422)
    expect((await request(app).post("/entries/save").send({ text, items: [] })).status).toBe(422)
    expect(db.givenText.create).not.toHaveBeenCalled()
  })
})

describe("GET and DELETE", () => {
  it("lists only this person's, with dates as days", async () => {
    db.entry.findMany.mockResolvedValue([{ id: "e1", date: new Date("2026-11-28T00:00:00Z") }, { id: "e2", date: null }])
    const res = await request(app).get("/entries")
    expect(res.body.data.entries.map((e: { date: string | null }) => e.date)).toEqual(["2026-11-28", null])
    expect(db.entry.findMany.mock.calls[0][0].where).toEqual({ userId: "u1", archivedAt: null })
  })

  it("removes one with Undo, and not someone else's", async () => {
    db.entry.findFirst.mockResolvedValueOnce({ id: "e1", title: "Sana owes 1200" }).mockResolvedValueOnce(null)
    const res = await request(app).delete("/entries/e1")
    expect(res.body.data.activityId).toBe("act1")
    expect(record.mock.calls[0][1].undo).toEqual({ kind: "RESTORE_ENTRY", entryId: "e1" })
    expect((await request(app).delete("/entries/other")).status).toBe(404)
    expect(db.entry.findFirst.mock.calls[1][0].where).toMatchObject({ userId: "u1" })
  })
})
