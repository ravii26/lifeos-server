// Five invented people again: what they tell and what they ask, with no subject treated specially.
import { describe, expect, it } from "vitest"
import { dayWords, lastFor, newBest, numbersWithUnits, steady, toldPlainly, recall, recallAsk, recallReply, toldByCode, topicFor, type Past } from "./record.rules.js"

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

describe("last time, when they start something", () => {
  const p = (title: string, day: string, detail: string | null = null, topic = "Other"): Past => ({ title, detail, topic, day, numbers: [] })
  const past = [
    p("Song 2", "2026-11-26", "Stopped at: the chorus", "Guitar"),
    p("Squat 30 kg x 10", "2026-11-25", null, "Gym"),
    p("Bench press 50 kg", "2026-11-24", null, "Gym"),
    p("Squat 27.5 kg x 10", "2026-11-20", null, "Gym"),
  ]

  it("finds the newest record of the same thing, and where they stopped", () => {
    expect(lastFor("Squat", past, "2026-11-27")).toMatchObject({ last: "Wed 25 Nov: Squat 30 kg x 10", stoppedAt: null })
    expect(lastFor("Song 2 practice", past, "2026-11-27")).toMatchObject({ last: "yesterday: Song 2", stoppedAt: "the chorus" })
  })

  it("says nothing rather than something wrong", () => {
    expect(lastFor("Bench rows for back", past, "2026-11-27").last).toBeNull()
    expect(lastFor("Read chapter 4", past, "2026-11-27").last).toBeNull()
    expect(lastFor("", past, "2026-11-27").last).toBeNull()
  })
})

describe("what happened, said plainly", () => {
  it("keeps short statements that something happened", () => {
    expect(toldPlainly("Raj paid 500")).toMatchObject({ title: "Raj paid 500", numbers: [{ value: 500 }] })
    expect(toldPlainly("finished chapter 3.")).toMatchObject({ title: "finished chapter 3" })
    expect(toldPlainly("did 3 sets of squats, 30 kg")?.numbers.map((n) => n.value)).toEqual([3, 30])
    expect(toldPlainly("walked 5 km yesterday")).toMatchObject({ dayOffset: -1 })
    expect(toldPlainly("Sana paid 300 for the bags")).not.toBeNull()
  })

  it("leaves plans, questions, requests and feelings to the rest of chat", () => {
    for (const t of [
      "pay Raj 500",
      "Raj will pay 500 tomorrow",
      "did Raj pay?",
      "what did I do last time",
      "remind me I paid the bill",
      "I need to finish chapter 3",
      "had a bad day",
      "felt low after work",
      "show what I did this week",
      "hello",
      "gym",
    ]) {
      expect(toldPlainly(t), t).toBeNull()
    }
  })
})

describe("bests and plateaus, for anything with numbers", () => {
  const p = (title: string, day: string): Past => ({ title, detail: null, topic: "Other", day, numbers: numbersWithUnits(title) })

  it("a new best beats every earlier record of the same thing", () => {
    const past = [p("Squat 30 kg x 10", "2026-11-25"), p("Squat 27.5 kg x 10", "2026-11-20"), p("Bench 50 kg x 8", "2026-11-24")]
    expect(newBest({ title: "Squat 32.5 kg x 8", numbers: numbersWithUnits("Squat 32.5 kg x 8") }, past)).toBe("New best: 32.5 kg.")
    expect(newBest({ title: "Squat 30 kg x 10", numbers: numbersWithUnits("Squat 30 kg x 10") }, past)).toBeNull()
    // One earlier record is not a history yet.
    expect(newBest({ title: "Bench 55 kg x 5", numbers: numbersWithUnits("Bench 55 kg x 5") }, past)).toBeNull()
    expect(newBest({ title: "Read 20 pages", numbers: numbersWithUnits("Read 20 pages") }, [p("Read 10 pages", "2026-11-20"), p("Read 15 pages", "2026-11-22")])).toBe("New best: 20 pages.")
  })

  it("the same number for two weeks or more: one idea, never a judgement", () => {
    const flat = [p("Bench 50 kg x 8", "2026-11-27"), p("Bench 50 kg x 8", "2026-11-20"), p("Bench 50 kg x 8", "2026-11-12")]
    expect(steady("Bench", flat, "2026-11-28")).toBe("Same for 2 weeks. A lighter week, or a different version, often moves it again.")
    expect(steady("Bench", [p("Bench 52.5 kg x 8", "2026-11-27"), ...flat.slice(1)], "2026-11-28")).toBeNull()
    expect(steady("Bench", flat.slice(0, 2), "2026-11-28")).toBeNull()
  })
})
