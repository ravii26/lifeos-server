// Invented subjects: nothing here knows anyone's life.
import { describe, expect, it } from "vitest"
import { courseParts, daysSaid, hikeReply, outdoorThing, rainReply, rainVersion } from "./days.rules.js"

const BANNED = /missed|behind|overdue|streak|failed|you haven't|lazy|should have/i
const TODAY = "2026-11-30"

describe("rain (MO6)", () => {
  it("reads it is raining, and nothing else", () => {
    for (const t of ["it's raining", "It is pouring outside!", "raining today", "Heavy rain outside", "its raining again"]) {
      expect(daysSaid(t, TODAY), t).toEqual({ kind: "RAIN" })
    }
    expect(daysSaid("will it rain tomorrow?", TODAY)).toBeNull()
    expect(daysSaid("I love the rain", TODAY)).toBeNull()
  })

  it("turns outdoor things indoors, with words that never count against them", () => {
    expect(outdoorThing("Evening walk")).toBe(true)
    expect(outdoorThing("Cycle to the lake")).toBe(true)
    expect(outdoorThing("Read 10 pages")).toBe(false)
    expect(outdoorThing("Runway notes")).toBe(false)
    const v = rainVersion("Morning run", 30)
    expect(v).toEqual({ title: "Morning run, indoors", minutes: 15, minimum: "A few minutes of moves at home, or rest. Both count." })
    expect(rainReply(["Morning run"])).toContain("Morning run can be an indoor version")
    for (const r of [rainReply(["Walk"]), rainReply([]), v.minimum]) expect(r).not.toMatch(BANNED)
  })
})

describe("a salary hike (MN4)", () => {
  it("reads a hike as news, not a question", () => {
    for (const t of ["got a hike!", "I got a salary hike", "My salary went up", "new CTC is 12 LPA", "received my increment"]) {
      expect(daysSaid(t, TODAY), t).toEqual({ kind: "HIKE" })
    }
    expect(daysSaid("how do I ask for a raise?", TODAY)).toBeNull()
    expect(daysSaid("should I expect a hike this year", TODAY)).toBeNull()
  })

  it("offers learning, never advice", () => {
    expect(hikeReply()).toMatch(/money plan/)
    expect(hikeReply()).toMatch(/never tell you what to buy/)
    expect(hikeReply()).not.toMatch(BANNED)
  })
})

describe("a course with sections (LN5)", () => {
  it("splits a name and its sections from one line", () => {
    expect(daysSaid("started a course: Web basics: HTML, CSS, JavaScript and hosting", TODAY)).toEqual({
      kind: "COURSE",
      title: "Web basics",
      sections: ["HTML", "CSS", "JavaScript", "Hosting"],
    })
  })

  it("reads one section a line, with numbers or bullets", () => {
    const s = daysSaid("I joined a course on pottery\n1. Wedging clay\n2. Centering\n3. Pulling walls\n- Trimming", TODAY)
    expect(s).toEqual({ kind: "COURSE", title: "Pottery", sections: ["Wedging clay", "Centering", "Pulling walls", "Trimming"] })
  })

  it("keeps a course without sections as a goal only", () => {
    expect(daysSaid("enrolled in a course called Spoken Spanish", TODAY)).toEqual({ kind: "COURSE", title: "Spoken Spanish", sections: [] })
  })

  it("drops repeats and keeps at most twelve", () => {
    const many = Array.from({ length: 15 }, (_, i) => `Part ${String.fromCharCode(65 + i)}`).join(", ")
    expect(courseParts(`Big course: ${many}, Part A`).sections).toHaveLength(12)
  })

  it("leaves questions about courses to the rest of chat", () => {
    expect(daysSaid("which course should I take?", TODAY)).toBeNull()
  })
})

describe("the day after a big effort (RC11)", () => {
  it("an hour or more in an area yesterday makes its things lighter today", async () => {
    const { afterBigEffort, lighterSize } = await import("./days.rules.js")
    expect(afterBigEffort(75)).toBe(true)
    expect(afterBigEffort(40)).toBe(false)
    expect(lighterSize(40)).toBe(20)
    expect(lighterSize(15)).toBe(10)
    expect(lighterSize(null)).toBe(15)
  })
})

describe("money questions and sleepless nights (MN3, NT3)", () => {
  it("never gives investment advice", async () => {
    const { daysSaid, investReply } = await import("./days.rules.js")
    for (const t of ["should I buy Tata stock?", "Should I invest in crypto now", "which stock should I buy", "can I put my money in a mutual fund?"]) {
      expect(daysSaid(t, TODAY), t).toEqual({ kind: "INVEST" })
    }
    expect(daysSaid("should I buy a new phone?", TODAY)).toBeNull()
    expect(investReply()).toMatch(/won't tell you what to buy/)
  })

  it("can't sleep: write it down, kept on the phone", async () => {
    const { daysSaid, cantSleepReply } = await import("./days.rules.js")
    expect(daysSaid("can't sleep", TODAY)).toEqual({ kind: "CANT_SLEEP" })
    expect(daysSaid("I cannot sleep, too much on my mind", TODAY)).toEqual({ kind: "CANT_SLEEP" })
    expect(daysSaid("I can't sleep before 1 most nights, what should I change?", TODAY)).toBeNull()
    expect(cantSleepReply()).toMatch(/on this phone only/)
    expect(cantSleepReply()).not.toMatch(BANNED)
  })
})
