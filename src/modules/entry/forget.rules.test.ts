import { describe, expect, it } from "vitest"
import { forgetAsked, matching } from "./forget.rules.js"

describe("what they ask to delete", () => {
  it("takes a plan by name, or everything they gave", () => {
    expect(forgetAsked("delete my workout plan")).toEqual({ all: false, words: ["workout"] })
    expect(forgetAsked("Remove the shop list please")).toEqual({ all: false, words: ["shop"] })
    expect(forgetAsked("delete everything I gave you")).toEqual({ all: true })
    expect(forgetAsked("clear all my plans")).toEqual({ all: true })
  })

  it("leaves the rest to the other deletes, and never matches the account", () => {
    for (const t of ["delete everything", "delete my account", "delete all my data", "remove my gym habit", "delete the guitar goal", "delete milk", "delete my plan"]) {
      expect(forgetAsked(t), t).toBeNull()
    }
  })
})

describe("which saved things go", () => {
  const e = (topic: string, title: string, sourceId: string | null) => ({ topic, title, detail: null, sourceId })
  const kept = [e("Gym", "back and biceps", "g1"), e("Gym", "workout warm up", "g1"), e("Other", "squats", "g1"), e("Shop", "Sana owes 1200", "g2")]

  it("takes the whole of what came together, and nothing else", () => {
    expect(matching(kept, ["workout"]).map((x) => x.title)).toEqual(["back and biceps", "workout warm up", "squats"])
    expect(matching(kept, ["guitar"])).toEqual([])
  })
})
