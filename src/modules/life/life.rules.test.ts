// Invented people, any subject: nothing here knows gym, study or anyone's life.
import { describe, expect, it } from "vitest"
import { alsoMoves, checkTries, fading, ideaDue, lighterWeek, lookAgainKey, personToCall, ruleForToday, stillWant, triesByCode, tryDay, tryLine, tryReady } from "./life.rules.js"
import { lifeSaid } from "./life.chat.js"

const BANNED = /missed|behind|overdue|streak|failed|you haven't|lazy/i

describe("trying something for a week", () => {
  it("counts the days from the start, and asks once on day 7", () => {
    expect(tryDay("2026-11-20", "2026-11-20")).toBe(1)
    expect(tryLine("Explain with an example first", "2026-11-20", "2026-11-23")).toBe("Trying: Explain with an example first · day 4 of 7")
    expect(tryReady("2026-11-20", "2026-11-25")).toBe(false)
    expect(tryReady("2026-11-20", "2026-11-26")).toBe(true)
    expect(tryLine("Explain with an example first", "2026-11-20", "2026-12-04")).toBe("Trying: Explain with an example first. A week in: keep it?")
  })

  it("keeps only the AI's ideas that stay about what was given", () => {
    const text = "When explaining hard things, start with a familiar example. People remember stories better than lists."
    const tries = checkTries(
      ["Start your next explanation at work with a familiar example", "Buy shares of an index fund", "Tell a story instead of a list at dinner", "https://x.y spam example", "Start your next explanation at work with a familiar example", "Fourth idea about examples"],
      text,
    )
    expect(tries).toEqual(["Start your next explanation at work with a familiar example", "Tell a story instead of a list at dinner", "Fourth idea about examples"])
    expect(checkTries("not a list", text)).toEqual([])
  })

  it("without AI, offers their own sentences and invents nothing", () => {
    expect(triesByCode("Water the plants before the sun is high. Short walks after meals help digestion! see https://example.com")).toEqual([
      "Water the plants before the sun is high",
      "Short walks after meals help digestion",
    ])
  })
})

describe("their rules, ideas and old goals", () => {
  it("shows a rule when it meets today's plans", () => {
    const rules = [{ title: "Ask one real question, then listen", topic: "Parties" }, { title: "Check the stock list before ordering", topic: "Shop" }]
    expect(ruleForToday(rules, ["Order rice bags for the shop"])?.topic).toBe("Shop")
    expect(ruleForToday(rules, ["Water the plants"])).toBeNull()
  })

  it("parks an idea for a month, or when they say", () => {
    expect(lookAgainKey("kiosk suggests outfits", "2026-11-28")).toBe("2026-12-28")
    expect(lookAgainKey("open a second shop in 3 months", "2026-11-28")).toBe("2027-02-26")
    expect(lookAgainKey("in 2 weeks", "2026-11-28")).toBe("2026-12-12")
    expect(ideaDue("2026-12-28", "2026-12-27")).toBe(false)
    expect(ideaDue("2026-12-28", "2026-12-28")).toBe(true)
  })

  it("asks 'still want this?' only after six quiet weeks", () => {
    const goals = [
      { id: "g1", title: "Learn the violin", areaName: "Music", sinceKey: "2026-09-01", lastDoneKey: "2026-09-10" },
      { id: "g2", title: "Open a stall", areaName: "Shop", sinceKey: "2026-09-01", lastDoneKey: "2026-11-25" },
      { id: "g3", title: "Read more", areaName: "Reading", sinceKey: "2026-11-01", lastDoneKey: null },
    ]
    expect(stillWant(goals, "2026-11-28").map((g) => g.id)).toEqual(["g1"])
  })
})

describe("Ally needing you less over time", () => {
  const habit = (over: Partial<Parameters<typeof fading>[0][number]> = {}) => ({ id: "h", title: "Medicine at 9", createdKey: "2026-09-01", hasReminder: true, meantDays: 56, doneDays: 52, ...over })

  it("offers to stop reminding a routine that runs by itself", () => {
    expect(fading([habit()], "2026-11-28")).toHaveLength(1)
    expect(fading([habit({ doneDays: 40 })], "2026-11-28")).toHaveLength(0)
    expect(fading([habit({ hasReminder: false })], "2026-11-28")).toHaveLength(0)
    expect(fading([habit({ createdKey: "2026-11-01" })], "2026-11-28")).toHaveLength(0)
  })

  it("offers a lighter week, early in the week, after a full one", () => {
    const areas = [
      { id: "a", name: "Study", weeklyMinutes: 300, lastWeekMinutes: 60 },
      { id: "b", name: "Shop", weeklyMinutes: 120, lastWeekMinutes: 30 },
      { id: "c", name: "Walks", weeklyMinutes: null, lastWeekMinutes: 90 },
    ]
    const r = lighterWeek(areas, 1)!
    expect(r.line).toBe("Last week was full. Want this week a bit lighter?")
    expect(r.changes).toEqual([
      { id: "a", name: "Study", from: 300, to: 225 },
      { id: "b", name: "Shop", from: 120, to: 90 },
    ])
    expect(lighterWeek(areas, 4)).toBeNull()
    expect(lighterWeek(areas.map((a) => ({ ...a, lastWeekMinutes: a.weeklyMinutes ?? 0 })), 1)).toBeNull()
    expect(r.line).not.toMatch(BANNED)
  })

  it("someone to call: the one not spoken to for longest, only after three weeks", () => {
    const people = [
      { id: "p1", name: "Rahul", lastKey: "2026-10-20" },
      { id: "p2", name: "Mum", lastKey: "2026-11-26" },
      { id: "p3", name: "Sana", lastKey: null },
    ]
    expect(personToCall(people, "2026-11-28")).toEqual({ id: "p1", name: "Rahul", why: "You last spoke about 6 weeks ago." })
    expect(personToCall(people.slice(1), "2026-11-28")).toBeNull()
  })
})

describe("chat words", () => {
  it("needs a clear opening", () => {
    expect(lifeSaid("idea: kiosk suggests outfit combos")).toEqual({ kind: "IDEA", title: "kiosk suggests outfit combos" })
    expect(lifeSaid("Win - fixed the leak myself.")).toEqual({ kind: "WIN", title: "fixed the leak myself" })
    expect(lifeSaid("try: one question, then listen")).toEqual({ kind: "TRY", title: "one question, then listen" })
    expect(lifeSaid("rule: no phone at dinner")).toEqual({ kind: "RULE", title: "no phone at dinner" })
    expect(lifeSaid("I had an idea about the shop")).toBeNull()
    expect(lifeSaid("try to call mum tomorrow")).toBeNull()
  })
})

describe("one action, several goals", () => {
  const areas = [
    { name: "Study", goals: ["Finish the syllabus"] },
    { name: "English", goals: ["Speak in meetings without going blank"] },
    { name: "Shop", goals: ["Open a second shop"] },
  ]
  it("names the other areas a thing also moves, never its own", () => {
    expect(alsoMoves("Explain chapter 3 out loud in English", "Study", areas)).toEqual(["English"])
    expect(alsoMoves("Practise speaking for the next meeting", "Study", areas)).toEqual(["English"])
    expect(alsoMoves("Count the stock", "Shop", areas)).toEqual([])
  })
})
