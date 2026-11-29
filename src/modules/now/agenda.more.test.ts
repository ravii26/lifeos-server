// Invented days: nothing here is anyone's routine.
import { describe, expect, it } from "vitest"
import { agendaForDay, type AgendaDayInput } from "./agenda.rules.js"

const day = (o: Partial<AgendaDayInput> = {}): AgendaDayInput => ({
  dayKey: "2026-11-28",
  weekday: 6,
  nowMin: -1,
  isToday: false,
  blocks: [
    { block: "MORNING", start: "08:00", end: "12:00", freeMinutes: 240 },
    { block: "EVENING", start: "16:00", end: "21:00", freeMinutes: 300 },
    { block: "NIGHT", start: "21:00", end: "23:00", freeMinutes: 120 },
  ] as AgendaDayInput["blocks"],
  suggested: [{ block: "EVENING", start: "16:00", end: "21:00", freeMinutes: 300, items: [{ title: "Call Mira" }] }] as unknown as AgendaDayInput["suggested"],
  mode: "NORMAL",
  level: "NORMAL",
  busyUntilMin: null,
  wrapUpAt: null,
  due: [],
  doneToday: [],
  leftToday: [],
  week: [],
  own: [
    { title: "Water the plants", detail: null, topic: "Home", time: null },
    { title: "Sketching", detail: null, topic: "Art", time: null },
    { title: "Read", detail: null, topic: "Mind", time: null },
  ],
  ...o,
})

describe("weekend mornings (WK7)", () => {
  it("a weekend day off: a slower morning in two lines", () => {
    const m = agendaForDay(day()).find((i) => i.kind === "MORNING")!
    expect(m.title).toBe("A slower morning")
    expect(m.body.split("\n").filter((l) => !l.startsWith("and ")).length).toBeLessThanOrEqual(2)
  })

  it("a weekday keeps the usual morning", () => {
    const m = agendaForDay(day({ weekday: 3 })).find((i) => i.kind === "MORNING")!
    expect(m.title).toBe("Good morning")
  })
})

describe("free time right before bed (FR14)", () => {
  it("within an hour of bedtime: wind down, never a study block", () => {
    const late = day({
      weekday: 3,
      blocks: [
        { block: "MORNING", start: "07:00", end: "09:00", freeMinutes: 0 },
        { block: "OFFICE", start: "09:00", end: "21:30", freeMinutes: 0 },
        { block: "NIGHT", start: "22:15", end: "23:00", freeMinutes: 45 },
      ] as AgendaDayInput["blocks"],
    })
    const f = agendaForDay(late).find((i) => i.kind === "FREE")!
    expect(f.title).toBe("Wind down?")
    expect(f.body).toMatch(/quiet minutes/)
    expect(f.actions).toEqual([])
  })

  it("a long evening still asks the energy", () => {
    expect(agendaForDay(day({ weekday: 3 })).find((i) => i.kind === "FREE")?.body).toBe("How's your energy?")
  })
})
