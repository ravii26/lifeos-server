// Invented meals: nothing here knows anyone's diet.
import { describe, expect, it } from "vitest"
import { foodItems, foodReply, foodSaid, proteinHint, proteinOf, targetSaid } from "./food.rules.js"

const BANNED = /missed|behind|overdue|streak|failed|bad|cheat|guilt/i

describe("food log (only when turned on)", () => {
  it("reads what was eaten, with or without the meal", () => {
    expect(foodSaid("had 2 eggs and dal for lunch")).toEqual({ what: "2 eggs and dal", meal: "lunch" })
    expect(foodSaid("food: paneer roll, curd")).toEqual({ what: "paneer roll, curd", meal: null })
    expect(foodSaid("Dinner - 3 rotis with rajma")).toEqual({ what: "3 rotis with rajma", meal: "dinner" })
    expect(foodSaid("what should I eat?")).toBeNull()
    expect(foodSaid("had a long day")).toBeNull()
    expect(foodSaid("had paneer tikka")).toEqual({ what: "paneer tikka", meal: null })
  })

  it("counts protein roughly, and keeps what it doesn't know", () => {
    const items = foodItems("2 eggs and dal, a samosa")
    expect(items).toEqual([
      { text: "2 eggs", grams: 12 },
      { text: "dal", grams: 9 },
      { text: "a samosa", grams: null },
    ])
    expect(proteinOf(items)).toBe(21)
    expect(foodReply(items, 21, 120)).toBe("Kept. About 21 g protein there; about 21 g of 120 today. Not counted: a samosa.")
    expect(foodReply(items, 21, null)).not.toMatch(BANNED)
  })

  it("an evening hint only with a target, only when short, with foods they eat", () => {
    expect(proteinHint({ hour: 19, today: 40, target: 120, usual: ["paneer", "curd"] })).toBe("About 40 g protein so far today. Paneer or curd with dinner would help.")
    expect(proteinHint({ hour: 19, today: 90, target: 120, usual: [] })).toBeNull()
    expect(proteinHint({ hour: 14, today: 10, target: 120, usual: [] })).toBeNull()
    expect(proteinHint({ hour: 19, today: 10, target: null, usual: [] })).toBeNull()
    expect(proteinHint({ hour: 20, today: 10, target: 100, usual: [] })).not.toMatch(BANNED)
  })

  it("reads a protein target", () => {
    expect(targetSaid("protein target 120")).toBe(120)
    expect(targetSaid("set my protein goal to 100 g")).toBe(100)
    expect(targetSaid("protein target 5")).toBeNull()
  })
})
