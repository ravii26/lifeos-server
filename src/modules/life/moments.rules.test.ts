// Invented lives: nothing here knows anyone.
import { describe, expect, it } from "vitest"
import { callReply, momentSaid, peopleToCall } from "./moments.rules.js"

const BANNED = /missed|behind|overdue|streak|failed|lazy|should have|you haven't/i
const TODAY = "2026-11-28" // a Saturday
const MON = "2026-11-30" // a Monday

describe("different days in a sentence", () => {
  it("a rest weekend: holiday shape until Sunday (WE5)", () => {
    expect(momentSaid("lazy weekend", TODAY)).toMatchObject({ kind: "REST_WEEKEND", mode: "HOLIDAY", untilKey: "2026-11-29" })
    expect(momentSaid("taking the weekend off", TODAY)?.kind).toBe("REST_WEEKEND")
  })

  it("a holiday, a festival, a family event (WE6, DS4, WE3)", () => {
    expect(momentSaid("on holiday till Thursday", MON)).toMatchObject({ kind: "HOLIDAY", mode: "HOLIDAY", untilKey: "2026-12-03" })
    expect(momentSaid("Diwali today", MON)).toMatchObject({ kind: "FESTIVAL", mode: "HOLIDAY", untilKey: MON })
    expect(momentSaid("relatives are coming over", TODAY)).toMatchObject({ kind: "FAMILY_EVENT", quietUntil: "23:30" })
  })

  it("an office crunch: smallest versions for a few days (DS6)", () => {
    expect(momentSaid("deadline week, super busy", MON)).toMatchObject({ kind: "CRUNCH", mode: "BUSY", untilKey: "2026-12-03" })
  })

  it("pain or an injury: rest, never medical advice (DS2, GY7)", () => {
    const m = momentSaid("hurt my back at the gym", MON)!
    expect(m).toMatchObject({ kind: "INJURY", mode: "SICK", untilKey: "2026-12-01" })
    expect(m.reply).toMatch(/See a doctor if/)
    expect(momentSaid("knee pain since morning", MON)?.kind).toBe("INJURY")
  })

  it("travelling, out tonight, working from home (GY11, FR8, OF10)", () => {
    expect(momentSaid("travelling till Wednesday", MON)).toMatchObject({ kind: "TRAVEL", untilKey: "2026-12-02" })
    expect(momentSaid("out with friends tonight", MON)).toMatchObject({ kind: "OUT", quietUntil: "23:59" })
    expect(momentSaid("working from home today", MON)?.kind).toBe("WFH")
  })
})

describe("feelings", () => {
  it("lonely and who to call ask for people (EM7, PP5)", () => {
    expect(momentSaid("feeling lonely tonight", MON)).toMatchObject({ kind: "LONELY", people: true })
    expect(momentSaid("who should I call?", MON)).toMatchObject({ kind: "WHO_TO_CALL", people: true })
  })

  it("frustrated, guilt, and the heart path (EM8, EM9, EM4, LC4)", () => {
    expect(momentSaid("so frustrated with work today", MON)?.kind).toBe("FRUSTRATED")
    expect(momentSaid("wasted my whole evening on reels", MON)?.reply).toMatch(/^Rest happened/)
    expect(momentSaid("we broke up last night", MON)).toMatchObject({ kind: "HEART", mode: "BUSY", untilKey: "2026-12-14" })
    expect(momentSaid("can't stop thinking about my ex", MON)?.kind).toBe("HEART")
  })
})

describe("life changes", () => {
  it("a new job, a move, a promotion, a job lost, a wedding (LC1, LC2, LC8, LC7, LC5)", () => {
    expect(momentSaid("got a new job!", MON)).toMatchObject({ kind: "NEW_JOB", win: "A new job" })
    expect(momentSaid("moving to Pune next month", MON)).toMatchObject({ kind: "MOVING", mode: "BUSY" })
    expect(momentSaid("moving to Pune next month", MON)?.steps).toHaveLength(4)
    expect(momentSaid("got promoted today", MON)).toMatchObject({ kind: "PROMOTION", win: "A promotion" })
    expect(momentSaid("I got laid off", MON)).toMatchObject({ kind: "JOB_LOSS", mode: "BUSY" })
    expect(momentSaid("preparing for my sister's wedding", MON)?.steps).toHaveLength(2)
    expect(momentSaid("started dating someone", MON)?.kind).toBe("NEW_RELATIONSHIP")
  })

  it("questions go to the rest of chat", () => {
    expect(momentSaid("how do I deal with a breakup?", MON)).toBeNull()
    expect(momentSaid("should I take the new job?", MON)).toBeNull()
    expect(momentSaid("plan my week", MON)).toBeNull()
  })

  it("every reply is in wins-only words", () => {
    for (const t of ["lazy weekend", "Diwali today", "deadline week", "hurt my back", "travelling", "out with friends", "wfh", "so frustrated with work", "wasted my evening", "we broke up", "got a new job", "moving to Pune", "started dating", "planning my brother's wedding", "lost my job", "got promoted"]) {
      const m = momentSaid(t, MON)
      expect(m, t).not.toBeNull()
      expect(m!.reply, t).not.toMatch(BANNED)
    }
  })
})

describe("people to call", () => {
  it("longest since you spoke first, with why", () => {
    const p = peopleToCall([{ name: "Mira", lastKey: "2026-11-01" }, { name: "Dev", lastKey: "2026-10-01" }, { name: "Asha", lastKey: null }], MON)
    expect(p).toEqual([
      { name: "Dev", why: "about 9 weeks since you spoke" },
      { name: "Mira", why: "about 4 weeks since you spoke" },
    ])
    expect(callReply("WHO_TO_CALL", p)).toContain("• Dev: about 9 weeks since you spoke")
    expect(callReply("LONELY", [])).not.toMatch(BANNED)
  })
})

describe("events ahead, a new city, money basics, a changed target", () => {
  it("someone's wedding in January: kept, asked about a week before (CP9)", () => {
    const m = momentSaid("Rahul's sister's wedding in Jan", MON)!
    expect(m.kind).toBe("EVENT")
    expect(m.event).toEqual({ title: "Rahul's sister's wedding", dayKey: "2027-01-01", readyKey: "2026-12-25", family: true })
    expect(m.reply).toContain("Ally asks once if anything needs getting ready")
  })

  it("a family function on Sunday: a quiet day, not today (PP6)", () => {
    const m = momentSaid("family function on Sunday", MON)!
    expect(m.kind).toBe("EVENT")
    expect(m.event).toMatchObject({ title: "Family function", dayKey: "2026-12-06", family: true })
    expect(momentSaid("family function today", MON)?.kind).toBe("FAMILY_EVENT")
  })

  it("lonely in a new city: people first (XP4)", () => {
    expect(momentSaid("feeling lonely in this new city", MON)?.kind).toBe("LONELY_NEW_CITY")
    expect(callReply("LONELY_NEW_CITY", [])).toMatch(/call home.*meetup/s)
  })

  it("money basics: a weekly routine, learning only (MN1)", () => {
    const m = momentSaid("plan my money", MON)!
    expect(m.routine).toEqual({ title: "One money basics piece, 10 min", weekly: 1 })
    expect(m.reply).toMatch(/never tells you what to buy/)
  })

  it("a changed target keeps the plan (GL10)", () => {
    expect(momentSaid("my target changed from 12 LPA to 15 LPA", MON)?.target).toEqual({ from: "12 LPA", to: "15 LPA" })
    expect(momentSaid("goal is now 15 → 18", MON)?.target).toEqual({ from: "15", to: "18" })
  })
})
