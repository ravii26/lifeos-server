// Invented people and subjects: nothing here knows anyone's life.
import { describe, expect, it } from "vitest"
import { bigDayMorning, comparingReply, daysSaid, neverOffered, waitingTitle } from "./days.rules.js"
import { agendaForDay, looseShape, type AgendaDayInput } from "../now/agenda.rules.js"
import { seasonIntent } from "../season/season.phrases.js"

const BANNED = /missed|behind|overdue|streak|failed|you haven't|lazy|should have/i
const TODAY = "2026-11-28" // a Saturday

describe("words that change the day", () => {
  it("reads a big day with its date", () => {
    expect(daysSaid("interview tomorrow at 11", TODAY)).toEqual({ kind: "BIGDAY", title: "Interview at 11", dayKey: "2026-11-29" })
    expect(daysSaid("I have an exam on Monday", TODAY)).toEqual({ kind: "BIGDAY", title: "Exam", dayKey: "2026-11-30" })
    expect(daysSaid("big day: presentation to the board on 3 Dec", TODAY)?.kind).toBe("BIGDAY")
  })

  it("leaves questions and talk about big days to the rest of chat", () => {
    expect(daysSaid("how should I prepare for the interview tomorrow?", TODAY)).toBeNull()
    expect(daysSaid("the interview went well", TODAY)).toBeNull()
    expect(daysSaid("help me prep for my exam on Monday", TODAY)).toBeNull()
  })

  it("pauses and comes back", () => {
    expect(daysSaid("family emergency", TODAY)).toEqual({ kind: "PAUSE" })
    expect(daysSaid("Pause everything.", TODAY)).toEqual({ kind: "PAUSE" })
    expect(daysSaid("I'm back", TODAY)).toEqual({ kind: "BACK" })
    expect(daysSaid("pause the reading goal", TODAY)).toBeNull()
  })

  it("keeps waiting-on, never and allow", () => {
    expect(daysSaid("waiting on the client's reply", TODAY)).toEqual({ kind: "WAITING", title: "the client's reply" })
    expect(waitingTitle("the client's reply")).toBe("Any word on the client's reply?")
    expect(daysSaid("never suggest cold showers again", TODAY)).toEqual({ kind: "NEVER", title: "cold showers" })
    expect(daysSaid("don't suggest chess", TODAY)).toEqual({ kind: "NEVER", title: "chess" })
    expect(daysSaid("you can suggest chess again", TODAY)).toEqual({ kind: "ALLOW", title: "chess" })
  })

  it("never offers what was ruled out, by whole words", () => {
    expect(neverOffered("Chess puzzles, 10 min", ["chess"])).toBe(true)
    expect(neverOffered("Call Mira", ["chess"])).toBe(false)
    expect(neverOffered("Kitchen cleanup", ["it"])).toBe(false)
  })

  it("answers comparing with what's theirs, wins only", () => {
    expect(daysSaid("everyone else is so far ahead of me", TODAY)).toEqual({ kind: "COMPARING" })
    expect(daysSaid("I keep comparing myself with my friends", TODAY)).toEqual({ kind: "COMPARING" })
    const r = comparingReply(["Finished the pottery class", "Finished the pottery class", "Ran 3 km"])
    expect(r).toContain("• Finished the pottery class\n• Ran 3 km")
    expect(r).not.toMatch(BANNED)
    expect(comparingReply([])).not.toMatch(BANNED)
  })

  it("reads priority words as focus", () => {
    expect(seasonIntent("Pottery is priority 1 now")).toEqual({ kind: "FOCUS", name: "Pottery" })
    expect(seasonIntent("make Spanish my top priority")).toEqual({ kind: "FOCUS", name: "Spanish" })
  })
})

const day = (o: Partial<AgendaDayInput> = {}): AgendaDayInput => ({
  dayKey: TODAY,
  weekday: 6,
  nowMin: -1,
  isToday: false,
  blocks: [
    { block: "MORNING", start: "08:00", end: "12:00", freeMinutes: 240 },
    { block: "EVENING", start: "16:00", end: "21:00", freeMinutes: 300 },
    { block: "NIGHT", start: "21:00", end: "23:00", freeMinutes: 120 },
  ] as AgendaDayInput["blocks"],
  suggested: [
    { block: "MORNING", start: "08:00", end: "12:00", freeMinutes: 240, items: [{ title: "Sketching" }] },
    { block: "EVENING", start: "16:00", end: "21:00", freeMinutes: 300, items: [{ title: "Call Mira" }] },
  ] as unknown as AgendaDayInput["suggested"],
  mode: "NORMAL",
  level: "NORMAL",
  busyUntilMin: null,
  wrapUpAt: null,
  due: [],
  doneToday: [],
  leftToday: [],
  week: [],
  own: [],
  ...o,
})

describe("the morning on special days", () => {
  it("a big day says only that, and nothing else comes unasked", () => {
    const items = agendaForDay(day({ bigDay: "Interview at 11", own: [{ title: "Pay rent", detail: null, topic: "Other", time: "18:00" }] }))
    expect(items.map((i) => i.kind)).toEqual(["MORNING", "DUE"])
    expect(items[0]!.title).toBe("Today: Interview at 11")
    expect(items[0]!.body).toBe(bigDayMorning("x").body)
  })

  it("a free weekend day gets one loose shape", () => {
    expect(looseShape(day())).toBe("A free day. A loose shape, if you like: Sketching, then Call Mira. The rest is yours.")
    const m = agendaForDay(day()).find((i) => i.kind === "MORNING")!
    expect(m.body.split("\n")[0]).toContain("A loose shape")
    expect(m.body).not.toMatch(BANNED)
  })

  it("no shape on a work day, a weekday, a short day or with one idea", () => {
    expect(looseShape(day({ weekday: 3 }))).toBeNull()
    expect(looseShape(day({ blocks: [...day().blocks, { block: "OFFICE", start: "12:00", end: "16:00", freeMinutes: 0 }] as AgendaDayInput["blocks"] }))).toBeNull()
    expect(looseShape(day({ blocks: [{ block: "EVENING", start: "18:00", end: "21:00", freeMinutes: 180 }] as AgendaDayInput["blocks"] }))).toBeNull()
    expect(looseShape(day({ suggested: day().suggested.slice(0, 1) }))).toBeNull()
  })
})
