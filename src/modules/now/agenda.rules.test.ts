import { describe, expect, it } from "vitest"
import { agendaForDay, MAX_PER_DAY, MAX_UNASKED, UNASKED, type AgendaDayInput } from "./agenda.rules.js"
import { dayFromBasics, normalizeDay, type SuggestedBlock } from "./now.rules.js"

// Wake 7:00, work 10:00–19:00, bed 23:00; the evening free time starts at 19:00.
const blocks = normalizeDay(dayFromBasics({ wake: "07:00", sleep: "23:00", office: { start: "10:00", end: "19:00" } }))!

const suggested: SuggestedBlock[] = [
  { block: "EVENING", start: "19:00", end: "22:00", freeMinutes: 180, items: [{ sourceType: "HABIT", sourceId: "h1", title: "Read", minutes: 20, why: "", count: null }] },
] as unknown as SuggestedBlock[]

const plan = (title: string, time: string | null = null, topic = "Other") => ({ title, detail: null, topic, time })

const day = (over: Partial<AgendaDayInput> = {}): AgendaDayInput => ({
  dayKey: "2026-11-27",
  weekday: 5,
  nowMin: -1,
  isToday: true,
  blocks,
  suggested: [],
  mode: "NORMAL",
  level: "NORMAL",
  busyUntilMin: null,
  wrapUpAt: null,
  due: [],
  doneToday: [],
  leftToday: [],
  week: [],
  own: [],
  ...over,
})

const brief = (d: AgendaDayInput) => agendaForDay(d).map((i) => `${i.atMin / 60}h ${i.kind} ${i.title}`)

describe("what Ally sends unasked", () => {
  it("is nothing when there is nothing: no briefing, wrap-up or review", () => {
    for (let weekday = 0; weekday < 7; weekday++) expect(agendaForDay(day({ weekday }))).toEqual([])
  })

  it("says their own planned things at their time, even at work", () => {
    expect(brief(day({ level: "QUIETER", own: [plan("take medicine", "14:00"), plan("pack water bottle", "07:30")] }))).toEqual(["7.5h DUE pack water bottle", "14h DUE take medicine"])
  })

  it("greets the morning with today only, when there is something today", () => {
    const own = [plan("waves practice"), plan("pack water bottle", "07:30"), plan("call mum"), plan("water plants")]
    const [morning] = agendaForDay(day({ own, due: [{ title: "send the form", when: "today" }] }))
    expect(morning).toMatchObject({ kind: "MORNING", atMin: 7 * 60, title: "Good morning", body: "7:30 am pack water bottle\nwaves practice\ncall mum\nand 2 more", actions: [] })
    expect(agendaForDay(day({ suggested })).some((i) => i.kind === "MORNING")).toBe(false)
  })

  it("asks the energy when free time starts, only when there is something to offer", () => {
    const [morning, free, ...rest] = agendaForDay(day({ own: [plan("waves practice", null, "Physics")], suggested }))
    expect(morning!.kind).toBe("MORNING")
    expect(rest).toEqual([])
    expect(free).toMatchObject({ kind: "FREE", atMin: 19 * 60, title: "Free till 11 pm", body: "How's your energy?" })
    // A work day: the third button is "Still at work" (Android shows three at most).
    expect(free!.actions.map((a) => a.id)).toEqual(["LOW", "OKAY", "BUSY"])
    const dayOff = normalizeDay(dayFromBasics({ wake: "07:00", sleep: "23:00" }))!
    const offFree = agendaForDay(day({ blocks: dayOff, own: [plan("waves practice")], suggested })).find((i) => i.kind === "FREE")
    expect(offFree?.actions.map((a) => a.id)).toEqual(["LOW", "OKAY", "GOOD"])
    expect(agendaForDay(day({ suggested }))[0]).toMatchObject({ kind: "FREE", body: "How's your energy?" })
    expect(agendaForDay(day({})).some((i) => i.kind === "FREE")).toBe(false)
  })

  it("never more than three unasked a day", () => {
    const items = agendaForDay(day({ own: [plan("waves practice")], suggested }))
    expect(items.filter((i) => UNASKED.has(i.kind)).length).toBeLessThanOrEqual(MAX_UNASKED)
  })

  it("puts today's due to-dos in one message, a little before the free-time one", () => {
    const due = [
      { title: "order rice bags", when: "today" as const },
      { title: "send the form", when: "today" as const },
      { title: "tomorrow's thing", when: "tomorrow" as const },
    ]
    // Morning, when free time starts, and once more before bed: three moments at most.
    expect(brief(day({ due, suggested }))).toEqual(["7h MORNING Good morning", "19h DUE 2 things due today", "19.166666666666668h FREE Free till 11 pm", "22h DUE 2 things, if you like"])
  })

  it("quieter and busy keep only what is due", () => {
    const own = [plan("take medicine", "14:00")]
    for (const over of [{ level: "QUIETER" as const }, { mode: "BUSY" as const }, { busyUntilMin: 21 * 60 }]) {
      expect(agendaForDay(day({ own, suggested, ...over })).map((i) => i.kind)).toEqual(["DUE"])
    }
  })

  it("silent, sick, travelling or on holiday: nothing, except a doctor's plan at its time (LC6)", () => {
    const full = { own: [plan("call the plumber", "14:00")], suggested }
    for (const over of [{ level: "SILENT" as const }, { mode: "SICK" as const }, { mode: "TRAVEL" as const }, { mode: "HOLIDAY" as const }]) expect(agendaForDay(day({ ...full, ...over }))).toEqual([])
    const meds = { own: [plan("take medicine", "14:00")], suggested }
    expect(agendaForDay(day({ ...meds, level: "SILENT" }))).toEqual([])
    for (const mode of ["SICK", "TRAVEL", "HOLIDAY"] as const) expect(agendaForDay(day({ ...meds, mode })).map((i) => i.title)).toEqual(["take medicine"])
  })

  it("sends nothing already past, and never more than the limit", () => {
    expect(agendaForDay(day({ nowMin: 20 * 60, suggested, own: [plan("early", "07:30")] }))).toEqual([])
    const many = Array.from({ length: 20 }, (_, i) => plan(`thing ${i}`, `${String(i % 12 + 8).padStart(2, "0")}:00`))
    expect(agendaForDay(day({ own: many, suggested })).length).toBeLessThanOrEqual(MAX_PER_DAY)
  })

  it("never uses words that make someone feel behind", () => {
    const text = JSON.stringify(agendaForDay(day({ own: [plan("take medicine", "14:00"), plan("read")], due: [{ title: "x", when: "today" }], suggested })))
    expect(text).not.toMatch(/missed|behind|overdue|streak|you haven|nothing ticked/i)
  })
})
