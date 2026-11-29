// Invented routines: nothing here knows anyone's life.
import { describe, expect, it } from "vitest"
import { rareLine, rarelyHappens, type NewHabitIn } from "./life.rules.js"

const TODAY = "2026-11-30"
const h = (id: string, createdKey: string, meantDays: number, doneDays: number): NewHabitIn => ({ id, title: id, createdKey, meantDays, doneDays })

describe("a new routine that found little room (RC7)", () => {
  it("asks after two weeks when it happened on a quarter of its days or fewer", () => {
    const out = rarelyHappens([h("Evening stretch", "2026-11-14", 16, 2), h("Reading", "2026-11-14", 16, 9)], TODAY, new Set())
    expect(out.map((x) => x.id)).toEqual(["Evening stretch"])
  })

  it("waits before two weeks, and leaves old routines to the fading rule", () => {
    expect(rarelyHappens([h("New", "2026-11-25", 5, 0)], TODAY, new Set())).toEqual([])
    expect(rarelyHappens([h("Old", "2026-09-01", 56, 3)], TODAY, new Set())).toEqual([])
  })

  it("asks once: a kept answer is never asked again", () => {
    expect(rarelyHappens([h("Evening stretch", "2026-11-14", 16, 2)], TODAY, new Set(["Evening stretch"]))).toEqual([])
  })

  it("never counts what didn't happen", () => {
    expect(rareLine("Evening stretch")).toBe("Evening stretch has found little room since you added it. Keep it, or let it go for now?")
    expect(rareLine("x")).not.toMatch(/missed|behind|overdue|streak|failed|only \d/i)
  })
})
