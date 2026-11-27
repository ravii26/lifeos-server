// End to end through chat's code replies, with the database replaced: five invented people, one set of code.
import { beforeEach, describe, expect, it, vi } from "vitest"
import { dayFromBasics, normalizeDay, toMin } from "../now/now.rules.js"

const db = vi.hoisted(() => ({ entry: { findMany: vi.fn() }, task: { findMany: vi.fn() } }))
const clock = vi.hoisted(() => ({ todayKey: "2026-11-27", nowMin: 0, weekday: 5 }))
vi.mock("../../lib/prisma.js", () => ({ default: db }))
vi.mock("../now/now.service.js", () => ({
  getClock: async () => clock,
  getDay: async () => normalizeDay(dayFromBasics({ wake: "07:00", sleep: "23:00", office: { start: "10:00", end: "19:00" } })),
}))

const { dayPlans, keptFor, ownToday, whenChat } = await import("./when.service.js")

type Row = { kind: string; topic: string; title: string; detail?: string | null; days?: string[]; time?: string | null; date?: string | null }
let rows: Row[] = []
let tasks: { title: string; dueDate: Date }[] = []

beforeEach(() => {
  rows = []
  tasks = []
  db.entry.findMany.mockImplementation(async ({ where }: { where: { userId: string; kind?: string } }) => {
    expect(where.userId).toBe("u1")
    return rows
      .filter((r) => !where.kind || r.kind === where.kind)
      .map((r) => ({ detail: null, days: [], time: null, numbers: null, createdAt: new Date("2026-11-20T00:00:00Z"), ...r, date: r.date ? new Date(`${r.date}T00:00:00Z`) : null }))
  })
  db.task.findMany.mockImplementation(async () => tasks)
})

const at = (time: string) => (clock.nowMin = toMin(time))
const ask = async (q: string) => (await whenChat("u1", q))?.reply ?? null

describe("one set of code, five lives", () => {
  it("the student at 8 p.m.", async () => {
    rows = [
      { kind: "PLAN", topic: "Physics", title: "waves practice", days: ["FRI"], time: "20:00" },
      { kind: "HAPPENED", topic: "Physics", title: "physics chapter 3, example 2 left", date: "2026-11-25" },
    ]
    at("20:00")
    expect(await ask("what now?")).toBe("Now (20:00): waves practice. Last time, Wed 25 Nov: physics chapter 3, example 2 left.")
  })

  it("the shop owner's due order", async () => {
    tasks = [{ title: "order rice bags", dueDate: new Date("2026-11-27T00:00:00Z") }]
    at("19:30")
    expect(await ask("what should I do now?")).toBe("Due today: order rice bags.")
  })

  it("the parent asking about tomorrow", async () => {
    rows = [{ kind: "PLAN", topic: "School", title: "sports day, white shoes", days: ["SAT"] }]
    at("21:00")
    expect(await ask("what's needed tomorrow?")).toBe("Tomorrow:\n• sports day, white shoes")
  })

  it("the guitar learner at 11:10 at night", async () => {
    rows = [{ kind: "PLAN", topic: "Guitar", title: "guitar practice", days: ["SAT"], time: "21:30" }]
    at("23:10")
    expect(await ask("what now?")).toBe("It's your night. Sleep is the thing to do now. Tomorrow first: guitar practice at 21:30.")
  })

  it("someone who has given nothing is left to the rest of Ally", async () => {
    at("20:00")
    expect(await ask("what now?")).toBeNull()
    expect(await ask("what's on tomorrow?")).toBeNull()
    expect(await ask("who should I call?")).toBeNull()
  })
})

describe("Today", () => {
  it("shows their planned things, marks what they said is done, and nothing at night", async () => {
    rows = [
      { kind: "PLAN", topic: "School", title: "pack water bottle", days: ["FRI"], time: "07:30" },
      { kind: "PLAN", topic: "Home", title: "water plants", days: ["FRI"] },
      { kind: "HAPPENED", topic: "School", title: "pack water bottle done", date: "2026-11-27" },
    ]
    at("08:00")
    const day = await ownToday("u1")
    expect(day.plans.map((p) => [p.title, p.done])).toEqual([["pack water bottle", true], ["water plants", false]])
    expect(day.now).toBe("Today: water plants.")
    at("23:10")
    expect(await ownToday("u1")).toEqual({ night: true, now: null, plans: [] })
  })
})

describe("the day's plans for notifications", () => {
  it("leaves out what they said they did today, but not tomorrow's", async () => {
    rows = [
      { kind: "PLAN", topic: "School", title: "pack water bottle", days: ["FRI", "SAT"], time: "07:30" },
      { kind: "HAPPENED", topic: "School", title: "pack water bottle done", date: "2026-11-27" },
    ]
    expect(await dayPlans("u1", "2026-11-27", true)).toEqual([])
    expect((await dayPlans("u1", "2026-11-28", false)).map((p) => p.title)).toEqual(["pack water bottle"])
  })
})

describe("what the AI is shown", () => {
  it("is what matches the question, nearby plans and records", async () => {
    rows = [
      { kind: "LOOKUP", topic: "Shop", title: "Sana owes 1200" },
      { kind: "PLAN", topic: "Shop", title: "count stock", days: ["SAT"] },
      { kind: "PLAN", topic: "Home", title: "water plants", days: ["TUE"] },
      { kind: "HAPPENED", topic: "Shop", title: "Raj paid 500", date: "2026-11-26" },
    ]
    const shown = (await keptFor("u1", "who owes me money?", "2026-11-27")).map((i) => i.title)
    expect(shown).toEqual(expect.arrayContaining(["Sana owes 1200", "count stock", "Raj paid 500"]))
    expect(shown).not.toContain("water plants")
  })
})
