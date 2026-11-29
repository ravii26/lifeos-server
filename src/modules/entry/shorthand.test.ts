import { describe, expect, it } from "vitest"
import { toldShorthand } from "./record.rules.js"

describe("shorthand without log (CP1)", () => {
  it("reads sets and reps, with or without a weight", () => {
    expect(toldShorthand("bench 52.5 3x8")?.title).toBe("bench 52.5 3x8")
    expect(toldShorthand("pushups 3x15")?.title).toBe("pushups 3x15")
    expect(toldShorthand("Squat 60kg 5x5")?.numbers.length).toBeGreaterThan(0)
  })
  it("leaves sentences and questions alone", () => {
    expect(toldShorthand("call mom at 5")).toBeNull()
    expect(toldShorthand("what is 3x8?")).toBeNull()
    expect(toldShorthand("meeting 2x a week")).toBeNull()
  })
})
