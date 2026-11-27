// Five invented people again: what they tell and what they ask, with no subject treated specially.
import { describe, expect, it } from "vitest"
import { dayWords, numbersWithUnits, recall, recallAsk, recallReply, toldByCode, topicFor, type Past } from "./record.rules.js"

const past = (title: string, day: string, topic = "Other"): Past => ({ title, detail: null, topic, day, numbers: [] })

// Newest first, as the database returns them.
const history = [
  past("squat 30 kg 10 times", "2026-11-26", "Fitness"),
  past("Raj paid 500", "2026-11-25", "Shop"),
  past("guitar chorus of Blackbird", "2026-11-22", "Guitar"),
  past("physics chapter 3, example 2 left", "2026-11-21", "Exam"),
  past("squat 25 kg 12 times", "2026-11-19", "Fitness"),
  past("packed Anu's white shoes", "2026-11-18", "School"),
]

describe("telling", () => {
  it("needs a clear opening", () => {
    expect(toldByCode("log Raj paid ₹500")).toEqual({ title: "Raj paid ₹500", dayOffset: 0, numbers: [{ label: null, value: 500, unit: "₹" }] })
    expect(toldByCode("Record: chorus done yesterday.")).toMatchObject({ title: "chorus done yesterday", dayOffset: -1 })
    for (const other of ["I finished the report", "add milk to the list", "what's the log?", "log", "remind me to log hours", "logistics call at 5"]) expect(toldByCode(other)).toBeNull()
  })

  it("keeps numbers with their units, only as written", () => {
    expect(numbersWithUnits("squat 30 kg 10 times, read 12 pages, rs 1,200")).toEqual([
      { label: null, value: 30, unit: "kg" },
      { label: null, value: 10, unit: "times" },
      { label: null, value: 12, unit: "pages" },
      { label: null, value: 1200, unit: "₹" },
    ])
    expect(numbersWithUnits("5 mangoes")).toEqual([{ label: null, value: 5, unit: null }])
  })

  it("puts it under a part of their life when the words name one", () => {
    expect(topicFor("guitar chorus done", ["Shop", "Guitar"])).toBe("Guitar")
    expect(topicFor("bought rice", ["Guitar"])).toBe("Other")
  })
})

describe("asking about last time", () => {
  const ask = (q: string) => recall(recallAsk(q)!, history)

  it("finds each person's own thing", () => {
    expect(ask("what did I do last time for squats?")[0].title).toBe("squat 30 kg 10 times")
    expect(ask("when did I last hear from Raj? what did Raj pay last time")[0].title).toBe("Raj paid 500")
    expect(ask("where did I stop in guitar?")[0].title).toBe("guitar chorus of Blackbird")
    expect(ask("where did I leave off in physics")[0].title).toBe("physics chapter 3, example 2 left")
    expect(ask("pichli baar Anu ke shoes kab pack kiya tha")[0].title).toBe("packed Anu's white shoes")
  })

  it("gives the one before too, and the newest when nothing is named", () => {
    expect(recallReply(ask("squat last time?"), "2026-11-27")).toBe("Last time, yesterday: squat 30 kg 10 times.\nBefore that, Thu 19 Nov: squat 25 kg 12 times.")
    expect(ask("what did I do last time?")[0].title).toBe("squat 30 kg 10 times")
  })

  it("says it has nothing rather than guessing", () => {
    expect(recallReply(ask("when did I last water the plants"), "2026-11-27")).toMatch(/don't have that yet/)
  })

  it("leaves other questions alone", () => {
    for (const q of ["what should I do now?", "how much did I spend this month?", "what's my weight?", "remind me last thing tonight"]) expect(recallAsk(q)).toBeNull()
  })

  it("says the day plainly", () => {
    expect(dayWords("2026-11-27", "2026-11-27")).toBe("today")
    expect(dayWords("2026-11-22", "2026-11-27")).toBe("Sun 22 Nov")
  })
})
