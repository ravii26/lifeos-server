// Five different people, invented. The rules must treat them all alike: no subject is special.
import { describe, expect, it } from "vitest"
import { checkItems, chunks, numbersIn, quoted, understandByCode } from "./entry.rules.js"

export const PEOPLE = {
  student: "Exam on 12 March.\nPhysics:\nMondays: waves practice\nSyllabus unit 3 optics",
  shop: "Money owed to me:\nSana owes 1,200, said she pays Friday\nRaj owes 1200\nOrder rice bags by Saturday",
  parent: "School:\nThursday: sports day, white shoes\nSigned form to the teacher by Friday",
  guitar: "Songs I want: Blackbird, Yellow\nPractice every night at 9:30 pm",
  fitness: "Tuesday: back and biceps\nBreakfast is poha with curd\nSquat 30 kg 10 times yesterday",
}

const item = (over: Record<string, unknown>) => ({ kind: "LOOKUP", topic: "Shop", title: "Sana owes 1200", quote: "Sana owes 1,200", ...over })

describe("checking what the AI says it read", () => {
  it("keeps an item whose words are really theirs", () => {
    const got = checkItems([item({ numbers: [{ label: "owes", value: 1200 }] })], PEOPLE.shop)
    expect(got).toHaveLength(1)
    expect(got[0].numbers).toEqual([{ label: "owes", value: 1200, unit: null }])
  })

  it("drops what they never wrote", () => {
    expect(checkItems([item({ title: "Drink more water", quote: "drink two litres of water daily" })], PEOPLE.shop)).toEqual([])
    expect(checkItems([item({ quote: "" })], PEOPLE.shop)).toEqual([])
    expect(checkItems([item({ kind: "ADVICE" })], PEOPLE.shop)).toEqual([])
    expect(checkItems("not a list", PEOPLE.shop)).toEqual([])
  })

  it("drops a number that is not in their text", () => {
    const got = checkItems([item({ numbers: [{ value: 1200 }, { value: 450, unit: "kcal" }] })], PEOPLE.shop)
    expect(got[0].numbers.map((n) => n.value)).toEqual([1200])
  })

  it("keeps days and times only where they mean something, and only real ones", () => {
    const [plan] = checkItems([{ kind: "plan", topic: "Guitar", title: "Practice", quote: "Practice every night at 9:30 pm", days: ["monday", "Sun", "someday"], time: "21:30", date: "2027-02-30" }], PEOPLE.guitar)
    expect(plan).toMatchObject({ kind: "PLAN", days: ["MON", "SUN"], time: "21:30", date: null })
    const [look] = checkItems([{ kind: "LOOKUP", title: "Songs", quote: "Songs I want: Blackbird, Yellow", days: ["MON"], time: "9:00" }], PEOPLE.guitar)
    expect(look).toMatchObject({ days: [], time: null, topic: "Other" })
  })

  it("keeps the same thing once", () => {
    expect(checkItems([item({}), item({})], PEOPLE.shop)).toHaveLength(1)
  })

  it("reads words in any script", () => {
    expect(quoted("दूध लाना है", "कल दूध लाना है")).toBe(true)
    expect(quoted("चाय लाना है", "कल दूध")).toBe(false)
    expect(numbersIn("₹1,25,000 and 2.5 kg")).toEqual(new Set([125000, 2.5]))
  })
})

describe("without AI", () => {
  it("keeps every line of all five people, and invents nothing", () => {
    for (const text of Object.values(PEOPLE)) {
      const got = understandByCode(text)
      const lines = text.split("\n").filter((l) => !l.endsWith(":"))
      expect(got).toHaveLength(lines.length)
      for (const i of got) expect(text).toContain(i.quote)
    }
  })

  it("takes a heading as the part of life and a weekday as a plan", () => {
    const got = understandByCode(PEOPLE.parent)
    expect(got[0]).toMatchObject({ kind: "PLAN", topic: "School", days: ["THU"], title: "sports day, white shoes" })
    expect(got[1]).toMatchObject({ kind: "LOOKUP", topic: "School" })
  })
})

describe("a day written as a heading", () => {
  it("covers the lines under it, as most weekly plans are written", () => {
    const got = understandByCode("Monday - Chest:\nbench press\nTuesday\nsquats\nlunges")
    expect(got.map((i) => [i.kind, i.days.join(), i.title])).toEqual([["PLAN", "MON", "bench press"], ["PLAN", "TUE", "squats"], ["PLAN", "TUE", "lunges"]])
    expect(got[0]!.detail).toBe("Chest")
  })
})

describe("long documents", () => {
  it("are cut between lines and lose nothing", () => {
    const text = Array.from({ length: 300 }, (_, i) => `line ${i} of a long document about something`).join("\n")
    const parts = chunks(text, 1000)
    expect(parts.length).toBeGreaterThan(5)
    expect(parts.every((p) => p.length <= 1000)).toBe(true)
    expect(parts.join("\n")).toBe(text)
  })

  it("cut a very long line at a space", () => {
    const line = "word ".repeat(500).trim()
    const parts = chunks(line, 400)
    expect(parts.every((p) => p.length <= 400)).toBe(true)
    expect(parts.join(" ")).toBe(line)
  })
})
