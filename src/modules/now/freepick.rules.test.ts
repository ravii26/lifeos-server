import { describe, expect, it } from "vitest"
import { freePick } from "./freepick.rules.js"
import type { FreePick } from "./free.rules.js"

const pick = (title: string, minutes: number, extra: Partial<FreePick> = {}): FreePick => ({
  sourceType: "TASK",
  sourceId: title,
  title,
  count: null,
  minutes,
  fullMinutes: minutes,
  smaller: false,
  minimum: "",
  why: `Why ${title}.`,
  areaId: "a1",
  areaName: "Study",
  lane: "PUSH",
  ...extra,
})
const own = (title: string) => ({ title, detail: null, topic: "Shop" })

describe("the free-time message after the energy answer", () => {
  it("offers their own planned thing first, with why and a 2-minute start", () => {
    const r = freePick({ energy: "OKAY", own: [own("count the stock")], picks: [pick("chapter 3", 30)], index: 0 })
    expect(r).toMatchObject({ kind: "PICK", title: "count the stock", sourceType: "ENTRY", sourceId: "count the stock", more: true })
    expect(r.body).toBe("You planned it for today. Start for 2 minutes.")
  })

  it("'Something else' walks the list, then rest", () => {
    const o = { energy: "OKAY" as const, own: [own("count the stock")], picks: [pick("chapter 3", 30)] }
    expect(freePick({ ...o, index: 1 })).toMatchObject({ kind: "PICK", title: "chapter 3", more: false })
    expect(freePick({ ...o, index: 2 })).toMatchObject({ kind: "REST", title: "That's everything for now", body: "Rest counts too." })
  })

  it("low energy: small things first, and rest is always offered", () => {
    const r = freePick({ energy: "LOW", own: [own("count the stock")], picks: [pick("long essay", 45), pick("tidy desk", 10)], index: 0 })
    expect(r.title).toBe("tidy desk")
    expect(r.body).toContain("Two minutes is enough, or rest.")
  })

  it("shows the smaller version when free time shrank it", () => {
    const r = freePick({ energy: "LOW", own: [], picks: [pick("long run", 10, { smaller: true, minimum: "Walk 10 minutes." })], index: 0 })
    expect(r.title).toBe("Walk 10 minutes")
  })

  it("nothing waiting: rest, without inventing work", () => {
    expect(freePick({ energy: "GOOD", own: [], picks: [], index: 0 })).toMatchObject({ kind: "REST", title: "Nothing is waiting" })
    expect(freePick({ energy: "LOW", own: [], picks: [], index: 0 })).toMatchObject({ kind: "REST", title: "Rest tonight" })
  })

  it("never uses guilt words", () => {
    for (const energy of ["LOW", "OKAY", "GOOD"] as const) {
      for (let index = 0; index < 4; index++) {
        const r = freePick({ energy, own: [own("a")], picks: [pick("b", 20), pick("c", 5)], index })
        expect(`${r.title} ${r.body}`).not.toMatch(/missed|behind|overdue|streak|failed|you haven't/i)
      }
    }
  })
})

describe("someone to call, in free time", () => {
  const person = { id: "p1", name: "Rahul", why: "You last spoke about 5 weeks ago." }
  it("is offered second, never as the default", () => {
    const o = { energy: "OKAY" as const, own: [own("count the stock")], picks: [pick("chapter 3", 30)], person }
    expect(freePick({ ...o, index: 0 }).title).toBe("count the stock")
    expect(freePick({ ...o, index: 1 })).toMatchObject({ title: "Call Rahul?", sourceType: "PERSON", sourceId: "p1", body: "You last spoke about 5 weeks ago." })
    expect(freePick({ ...o, index: 2 }).title).toBe("chapter 3")
  })
  it("with nothing else waiting, it is the one thing", () => {
    expect(freePick({ energy: "LOW", own: [], picks: [], index: 0, person })).toMatchObject({ title: "Call Rahul?" })
  })
})
