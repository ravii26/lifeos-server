// Five invented people at different times of day. No rule knows any of their subjects.
import { describe, expect, it } from "vitest"
import { dayFromBasics, normalizeDay, toMin } from "../now/now.rules.js"
import type { Past } from "./record.rules.js"
import { asksNow, dayAsked, dayReply, nightOf, whatNow, type Plan, type When } from "./when.rules.js"

// The day as the server reads it back: wake 7:00, work 10:00–19:00, bed 23:00.
const blocks = normalizeDay(dayFromBasics({ wake: "07:00", sleep: "23:00", office: { start: "10:00", end: "19:00" } }))!
const FRIDAY = "2026-11-27"

const plan = (title: string, days: string[], time: string | null = null, topic = "Other"): Plan => ({ title, detail: null, topic, days, time })
const past = (title: string, day: string, topic = "Other"): Past => ({ title, detail: null, topic, day, numbers: [] })
const when = (over: Partial<When> & { at: string }): When => ({ today: FRIDAY, nowMin: toMin(over.at), blocks, plans: [], due: [], past: [], ...over })

const student = { plans: [plan("waves practice", ["FRI"], "20:00", "Physics")], past: [past("physics chapter 3, example 2 left", "2026-11-25", "Physics")] }
const parent = { plans: [plan("sports day, white shoes", ["SAT"]), plan("pack water bottle", ["MON", "TUE", "WED", "THU", "FRI", "SAT"], "07:30")] }
const shop = { due: [{ title: "order rice bags", day: FRIDAY }] }
const guitar = { plans: [plan("guitar practice", ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"], "21:30", "Guitar")], past: [past("guitar chorus done", "2026-11-26", "Guitar")] }
const fitness = { plans: [plan("back and biceps", ["FRI"])] }

describe("the night", () => {
  it("is after bedtime and before waking", () => {
    expect(nightOf(blocks, toMin("23:10"))).toBe("after")
    expect(nightOf(blocks, toMin("05:00"))).toBe("before")
    expect(nightOf(blocks, toMin("22:30"))).toBeNull()
  })

  it("never offers work at 11:10 at night, to anyone", () => {
    for (const who of [student, parent, shop, guitar, fitness, {}]) {
      const said = whatNow(when({ at: "23:10", ...who }))!
      expect(said).toMatch(/^It's your night\. Sleep/)
    }
    expect(whatNow(when({ at: "23:10", ...parent }))).toBe("It's your night. Sleep is the thing to do now. Tomorrow first: pack water bottle at 07:30.")
  })
})

describe("what now", () => {
  it("answers each from their own things and the time", () => {
    expect(whatNow(when({ at: "20:05", ...student }))).toBe("Now (20:00): waves practice. Last time, Wed 25 Nov: physics chapter 3, example 2 left.")
    expect(whatNow(when({ at: "19:30", ...student }))).toMatch(/^Next, at 20:00: waves practice/)
    expect(whatNow(when({ at: "07:25", ...parent }))).toBe("Now (07:30): pack water bottle.")
    expect(whatNow(when({ at: "20:00", ...shop }))).toBe("Due today: order rice bags.")
    expect(whatNow(when({ at: "21:30", ...guitar }))).toBe("Now (21:30): guitar practice. Last time, yesterday: guitar chorus done.")
    expect(whatNow(when({ at: "20:00", ...fitness }))).toBe("Today: back and biceps.")
  })

  it("does not repeat what they said they did today", () => {
    expect(whatNow(when({ at: "20:00", ...fitness, past: [past("back and biceps done", FRIDAY)] }))).toBeNull()
  })

  it("says only timed things during work, and nothing when it has nothing", () => {
    expect(whatNow(when({ at: "14:00", ...fitness, ...shop }))).toBeNull()
    expect(whatNow(when({ at: "14:00", plans: [plan("medicine", ["FRI"], "14:00")] }))).toBe("Now (14:00): medicine.")
    expect(whatNow(when({ at: "20:00" }))).toBeNull()
  })

  it("takes only a plain what-now question", () => {
    for (const q of ["what now?", "What should I do now", "what next", "ab kya karu?"]) expect(asksNow(q)).toBe(true)
    for (const q of ["what should I eat now?", "what do I do when anxious?", "I have 20 minutes", "what did I do last time?"]) expect(asksNow(q)).toBe(false)
  })
})

describe("a day", () => {
  it("lists what is on it", () => {
    expect(dayAsked("what's needed tomorrow?", FRIDAY)).toBe("2026-11-28")
    expect(dayAsked("what do I have on Monday", FRIDAY)).toBe("2026-11-30")
    expect(dayAsked("kal kya hai?", FRIDAY)).toBe("2026-11-28")
    expect(dayReply(when({ at: "21:00", ...parent }), "2026-11-28")).toBe("Tomorrow:\n• 07:30 pack water bottle\n• sports day, white shoes")
    expect(dayReply(when({ at: "21:00" }), "2026-11-28")).toBeNull()
  })

  it("takes the ways people actually ask about a day", () => {
    for (const q of ["What I have to do on Tuesday?", "what workout do I have on tuesday", "what should I do on Tuesday", "on Tuesday what do I have to do", "show my plan for Tuesday", "Tuesday workout?"]) {
      expect(dayAsked(q, FRIDAY), q).toBe("2026-12-01")
    }
  })

  it("leaves other questions alone", () => {
    for (const q of ["what should I eat today?", "what did I spend today", "add milk tomorrow", "who should I call today?"]) expect(dayAsked(q, FRIDAY)).toBeNull()
  })
})
