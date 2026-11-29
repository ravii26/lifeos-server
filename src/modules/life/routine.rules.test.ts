import { describe, expect, it } from "vitest"
import { hhmm, isWakeOrSleep, routineCheck, routineTimes } from "./routine.rules.js"

describe("a new day in one sentence", () => {
  it("reads wake and lights out in the usual ways", () => {
    expect(routineTimes("wake 5:55, run 6:15, gym 6:50, lights out 23:00")).toEqual({ wake: 355, lightsOut: 1380 })
    expect(routineTimes("Wake up at 6 am and sleep by 11")).toEqual({ wake: 360, lightsOut: 1380 })
    expect(routineTimes("get up 7.30, bed 12:30 am")).toEqual({ wake: 450, lightsOut: 1470 })
    expect(routineTimes("gym in the evening")).toEqual({ wake: null, lightsOut: null })
  })

  it("wake and sleep are the day itself, not planned things", () => {
    expect(isWakeOrSleep("Wake up")).toBe(true)
    expect(isWakeOrSleep("Lights out")).toBe(true)
    expect(isWakeOrSleep("Easy run")).toBe(false)
  })

  it("a big bedtime change moves in 30-minute steps, said once", () => {
    const c = routineCheck({ wake: 355, lightsOut: 1380, currentWake: 540, currentLightsOut: 1590, items: 3 })
    expect(c.lines).toEqual(["Lights out moves from 2:30 to 23:00. That won't hold overnight, so Ally moves it 30 minutes at a time, once each step holds."])
    expect(hhmm(c.now.lightsOut)).toBe("02:00")
    expect(hhmm(c.now.wake)).toBe("08:30")
    expect(hhmm(c.target!)).toBe("23:00")
  })

  it("a small change applies at once", () => {
    const c = routineCheck({ wake: 390, lightsOut: 1380, currentWake: 420, currentLightsOut: 1410, items: 2 })
    expect(c.lines).toEqual([])
    expect(c.now).toEqual({ wake: 390, lightsOut: 1380 })
    expect(c.target).toBeNull()
  })

  it("says plainly when it's too little sleep or a lot in one day", () => {
    const c = routineCheck({ wake: 300, lightsOut: 1410, currentWake: 300, currentLightsOut: 1410, items: 5 })
    expect(c.lines).toEqual(["That gives about 5h 30 of sleep. Most people do better with about 7.", "That's 5 things in a day. Start with the ones that matter most; the rest can join later."])
    expect(c.lines.join(" ")).not.toMatch(/missed|behind|failed|lazy|should have/i)
  })
})

describe("free time shrinking with a new routine (RC8)", () => {
  it("counts the new things a week, from their words", async () => {
    const { weeklyMinutesOf } = await import("./routine.rules.js")
    expect(weeklyMinutesOf([{ title: "Walk 20 min", days: ["MON", "WED", "FRI"] }, { title: "Stretch", days: [] }])).toBe(90)
  })

  it("says once how the week adjusts, only when the areas no longer fit", async () => {
    const { freeTimeLine } = await import("./routine.rules.js")
    const line = freeTimeLine({ added: 210, free: 600, needed: 480 })
    expect(line).toBe("The new things take about 3h 30 a week out of your free time. Your areas keep their place: weekdays get shorter pieces, and the longer ones go to the weekend.")
    expect(line).not.toMatch(/missed|behind|overdue|streak|failed/i)
    expect(freeTimeLine({ added: 60, free: 900, needed: 300 })).toBeNull()
    expect(freeTimeLine({ added: 30, free: 400, needed: 390 })).toBeNull()
  })
})
