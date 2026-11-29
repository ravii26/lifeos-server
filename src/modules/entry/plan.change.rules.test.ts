// Invented routines: nothing here is anyone's week.
import { describe, expect, it } from "vitest"
import { applyChanges, fadesFromMorning, followWhatYouDid, moveMorningToEvening, planRecord } from "./plan.change.rules.js"
import { alternatives } from "../life/work.chat.js"

const MON = "2026-11-30"
const plans = [
  { title: "Gym: chest", detail: null, topic: "Body", days: ["MON"], time: "06:50" },
  { title: "Gym: legs", detail: null, topic: "Body", days: ["WED"], time: "06:50" },
  { title: "Gym: back", detail: null, topic: "Body", days: ["FRI"], time: "06:50" },
  { title: "Read 10 pages", detail: null, topic: "Mind", days: ["MON", "TUE", "WED", "THU", "FRI"], time: null },
]

describe("the week follows what you did (GY6)", () => {
  it("did Wednesday's plan on Monday: Wednesday gets Monday's", () => {
    const f = followWhatYouDid({ today: MON, plans, did: "legs day, squats 60 5x5", topic: "Body" })!
    expect(f.swap).toEqual({ kind: "PLAN_SWAP", date: "2026-12-02", title: "Gym: legs", detail: "Gym: chest" })
    const wed = applyChanges(plans.filter((p) => p.days.includes("WED")), "2026-12-02", [f.swap])
    expect(wed.map((p) => p.title)).toEqual(["Gym: chest", "Read 10 pages"])
  })

  it("doing today's own plan changes nothing", () => {
    expect(followWhatYouDid({ today: MON, plans, did: "chest, bench 50 3x8", topic: "Body" })).toBeNull()
  })

  it("something not planned this week changes nothing", () => {
    expect(followWhatYouDid({ today: MON, plans, did: "swim 30 min", topic: "Body" })).toBeNull()
  })
})

describe("a late morning moves to the evening (RC5)", () => {
  it("today's morning plans move to the evening start, in order", () => {
    const moves = moveMorningToEvening(plans, MON, "18:30")
    expect(moves).toEqual([{ kind: "PLAN_MOVE", date: MON, title: "Gym: chest", detail: "18:30" }])
    expect(applyChanges(plans.filter((p) => p.days.includes("MON")), MON, moves)[0]!.time).toBe("18:30")
  })
})

describe("runs by itself (MO7)", () => {
  it("done on most of its days for four weeks fades from the morning", () => {
    const past = Array.from({ length: 28 }, (_, i) => ({ title: "read 10 pages of my book", day: new Date(Date.parse(`${MON}T00:00:00Z`) - (i + 1) * 86_400_000).toISOString().slice(0, 10) }))
    const r = planRecord([plans[3]!], past, MON)[0]!
    expect(r.meant).toBe(20)
    expect(fadesFromMorning(r)).toBe(true)
    expect(fadesFromMorning({ meant: 20, done: 12 })).toBe(false)
    expect(fadesFromMorning({ meant: 6, done: 6 })).toBe(false)
  })
})

describe("something taken: two done before (GY8)", () => {
  it("from the same part of life, newest first, never the one taken", () => {
    const past = [
      { title: "bench 52.5 3x8", topic: "Body" },
      { title: "incline press 20 kg 3x10", topic: "Body" },
      { title: "push-ups 3x15", topic: "Body" },
      { title: "guitar 20 min", topic: "Music" },
    ]
    expect(alternatives("bench", past)).toEqual([
      { name: "Incline press", last: "incline press 20 kg 3x10" },
      { name: "Push-ups", last: "push-ups 3x15" },
    ])
    expect(alternatives("treadmill", past)).toEqual([])
  })
})

describe("the evening follows the morning (MO4) and two areas take turns (GL9)", async () => {
  const { morningFirst, alternateAreas } = await import("../now/freepick.rules.js")
  const pick = (id: string, areaId: string) => ({ sourceType: "TASK" as const, sourceId: id, title: id, count: null, minutes: 20, fullMinutes: 20, smaller: false, minimum: "", why: "Short this week.", areaId, areaName: areaId, lane: "PUSH" as never })
  it("started this morning and left open comes first, linked to the morning", () => {
    const out = morningFirst([pick("a", "x"), pick("b", "y")], new Set(["b"]))
    expect(out.map((p) => p.sourceId)).toEqual(["b", "a"])
    expect(out[0]!.why).toMatch(/started this one this morning/)
  })
  it("the area done less recently goes first", () => {
    const last = new Map([["x", "2026-11-29T10:00:00Z"], ["y", "2026-11-25T10:00:00Z"]])
    expect(alternateAreas([pick("a", "x"), pick("b", "y")], last).map((p) => p.sourceId)).toEqual(["b", "a"])
    expect(alternateAreas([pick("a", "y"), pick("b", "x")], last).map((p) => p.sourceId)).toEqual(["a", "b"])
  })
})

describe("a doctor's plan is held exactly (LC6)", async () => {
  const { heldExactly } = await import("./plan.change.rules.js")
  const { agendaForDay } = await import("../now/agenda.rules.js")
  it("knows medicine and physio, and nothing else", () => {
    expect(heldExactly("Metformin 500 mg after dinner")).toBe(true)
    expect(heldExactly("Physio: knee exercises")).toBe(true)
    expect(heldExactly("Eye drops")).toBe(true)
    expect(heldExactly("Morning run")).toBe(false)
  })
  it("still comes at its time on a sick day, said as given", () => {
    const items = agendaForDay({
      dayKey: "2026-11-30", weekday: 1, nowMin: 360, isToday: true,
      blocks: [{ block: "MORNING", start: "07:00", end: "09:00", freeMinutes: 0 }] as never,
      suggested: [], mode: "SICK", level: "NORMAL", busyUntilMin: null, wrapUpAt: null, due: [], doneToday: [], leftToday: [], week: [],
      own: [
        { title: "Metformin 500 mg", detail: null, topic: "Health", time: "08:00" },
        { title: "Morning run", detail: null, topic: "Body", time: "07:15" },
      ],
    })
    expect(items.map((i) => i.title)).toEqual(["Metformin 500 mg"])
    expect(items[0]!.body).toMatch(/^As your doctor gave it/)
  })
  it("never moves with a late morning", () => {
    const moves = moveMorningToEvening([{ title: "Tablet 5 mg", detail: null, topic: "Health", days: ["MON"], time: "08:00" }], MON, "18:30")
    expect(moves).toEqual([])
  })
})
