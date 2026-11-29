import { describe, expect, it } from "vitest"
import { weekStory } from "./week.rules.js"

describe("rest by choice counts (GY12)", () => {
  it("is said as rest in the week story", () => {
    const lines = weekStory({ areas: [{ name: "Body", mode: "PUSH", minutes: 120, days: 3 }], routines: [], happened: [], restDays: 2 })
    expect(lines).toContain("Rest by choice on 2 days. That counts.")
  })
  it("a quiet week stays one kind line", () => {
    expect(weekStory({ areas: [], routines: [], happened: [], restDays: 3 })).toEqual(["A quiet week. Rest counts too."])
  })
})
