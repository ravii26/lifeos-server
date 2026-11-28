// Keeping and recalling with the database replaced: scoped to the person, dated in their day, with Undo.
import { beforeEach, describe, expect, it, vi } from "vitest"

const db = vi.hoisted(() => ({ entry: { findMany: vi.fn(), create: vi.fn() }, area: { findMany: vi.fn() } }))
const record = vi.hoisted(() => vi.fn())
vi.mock("../../lib/prisma.js", () => ({ default: db }))
vi.mock("../../lib/rag.js", () => ({ getUserNow: async () => ({ isoDate: "2026-11-27", weekday: "Friday" }) }))
vi.mock("../activity/activity.service.js", () => ({ recordActivity: record }))

const { recallChat, tellChat } = await import("./record.service.js")

beforeEach(() => {
  vi.clearAllMocks()
  db.area.findMany.mockResolvedValue([{ name: "Shop" }])
  db.entry.create.mockResolvedValue({ id: "e1" })
  record.mockResolvedValue({ id: "act1" })
})

describe("log …", () => {
  it("keeps it under their part of life, on their day, with Undo", async () => {
    db.entry.findMany.mockResolvedValue([{ topic: "Guitar" }])
    const got = await tellChat("u1", "log guitar chorus done yesterday")
    expect(got).toMatchObject({ reply: "Kept: guitar chorus done yesterday (Guitar).", usedAi: false, actions: [{ type: "RECORDED", id: "e1", topic: "Guitar", activityId: "act1" }] })
    expect(db.entry.create.mock.calls[0][0].data).toMatchObject({ userId: "u1", kind: "HAPPENED", date: new Date("2026-11-26T00:00:00Z"), quote: "log guitar chorus done yesterday" })
    expect(record.mock.calls[0][1].undo).toEqual({ kind: "REMOVE_ENTRY", entryId: "e1" })
  })

  it("leaves other messages alone", async () => {
    // A statement like "I finished the report" is kept now (toldPlainly); questions and plans are not.
    expect(await tellChat("u1", "did I finish the report?")).toBeNull()
    expect(await tellChat("u1", "I need to finish the report")).toBeNull()
    expect(db.entry.create).not.toHaveBeenCalled()
  })
})

describe("last time?", () => {
  it("answers from this person's records", async () => {
    db.entry.findMany.mockResolvedValue([{ title: "bench press 50 kg 8 reps", detail: null, topic: "Fitness", date: new Date("2026-11-24T00:00:00Z"), createdAt: new Date(), numbers: null }])
    const got = await recallChat("u1", "what weight did I do last time on bench press?")
    expect(got?.reply).toBe("Last time, Tue 24 Nov: bench press 50 kg 8 reps.")
    expect(db.entry.findMany.mock.calls[0][0].where).toEqual({ userId: "u1", kind: "HAPPENED", archivedAt: null })
  })

  it("stays out of the way when they have told it nothing", async () => {
    db.entry.findMany.mockResolvedValue([])
    expect(await recallChat("u1", "when did I last call mum?")).toBeNull()
    expect(await recallChat("u1", "what should I do now?")).toBeNull()
  })
})
