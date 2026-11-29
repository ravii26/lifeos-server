/* =====================================================================
   A routine change in one sentence (plan Part D2, RC1–RC12): "wake 5:55,
   easy run 6:15 Mon Wed Fri, gym 6:50, cardio after work 20:30, lights out
   23:00". Ally shows the new day once, says any honest problem once, and
   moves there in 30-minute steps when it is far from today. Nothing about any
   activity is known here: the planned things come from the person's words.
   Pure rules.
   ===================================================================== */

const MIN = 24 * 60

const hm = (h: string, m: string | undefined, half: string | undefined): number | null => {
  let hour = Number(h)
  const minute = Number(m ?? 0)
  if (hour > 23 || minute > 59) return null
  const p = half?.toLowerCase().replace(/\./g, "")
  if (p === "pm" && hour < 12) hour += 12
  if (p === "am" && hour === 12) hour = 0
  return hour * 60 + minute
}

const TIME = String.raw`(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?`

/** Wake and lights out, when the sentence says them. */
export const routineTimes = (text: string): { wake: number | null; lightsOut: number | null } => {
  const wake = new RegExp(String.raw`\b(?:wake(?:\s+up)?|up|uthna|get up)\s*(?:at|by|around)?\s*` + TIME, "i").exec(text)
  const sleep = new RegExp(String.raw`\b(?:lights?\s*out|sleep|bed(?:time)?|so\s*jana)\s*(?:at|by|around)?\s*` + TIME, "i").exec(text)
  const w = wake ? hm(wake[1]!, wake[2], wake[3]) : null
  let s = sleep ? hm(sleep[1]!, sleep[2], sleep[3]) : null
  // "Sleep at 11" means night, not morning.
  if (s !== null && !sleep![3] && s < 12 * 60 && s >= 6 * 60) s += 12 * 60
  // After midnight reads past 24:00, so earlier and later compare simply.
  if (s !== null && s < 12 * 60) s += MIN
  return { wake: w, lightsOut: s }
}

/** A planned thing that only restates wake or sleep is not a separate item. */
export const isWakeOrSleep = (title: string): boolean => /\b(wake|get up|lights?\s*out|sleep|bed(time)?)\b/i.test(title)

export const STEP = 30

const clock = (m: number) => `${Math.floor((m % MIN) / 60)}:${String(m % 60).padStart(2, "0")}`

export interface RoutineCheck {
  lines: string[]
  // What Ally sets today: the new times, or the first 30-minute step towards them.
  now: { wake: number; lightsOut: number }
  // Where bedtime is moving to, when it moves in steps.
  target: number | null
}

/**
 * The honest check, said once (D2.2): too little sleep, and a big jump in
 * bedtime, which then moves in 30-minute steps. [current*] is today's day.
 */
export const routineCheck = (o: { wake: number | null; lightsOut: number | null; currentWake: number; currentLightsOut: number; items: number }): RoutineCheck => {
  const wake = o.wake ?? o.currentWake
  const lightsOut = o.lightsOut ?? o.currentLightsOut
  const lines: string[] = []
  const sleepMin = ((wake + MIN - (lightsOut % MIN)) % MIN) || MIN
  // Said only when clearly short; a few minutes under seven is not worth a line.
  if (sleepMin < 6 * 60 + 30) lines.push(`That gives about ${Math.floor(sleepMin / 60)}h ${String(sleepMin % 60).padStart(2, "0")} of sleep. Most people do better with about 7.`)
  const jump = o.currentLightsOut - lightsOut
  let now = { wake, lightsOut }
  let target: number | null = null
  if (jump > 60) {
    lines.push(`Lights out moves from ${clock(o.currentLightsOut)} to ${clock(lightsOut)}. That won't hold overnight, so Ally moves it 30 minutes at a time, once each step holds.`)
    // Wake moves with bedtime, never earlier than the new wake time.
    now = { lightsOut: o.currentLightsOut - STEP, wake: Math.max(wake, o.currentWake - STEP) }
    target = lightsOut
  }
  if (o.items >= 4) lines.push(`That's ${o.items} things in a day. Start with the ones that matter most; the rest can join later.`)
  return { lines, now, target }
}

/** Minutes a week the planned things take: "20 min" when said, else 30, times its days. */
export const weeklyMinutesOf = (items: { title: string; days: string[] }[]): number =>
  items.reduce((sum, i) => {
    const m = /(\d{1,3})\s*(?:min|mins|minutes)\b/i.exec(i.title)
    const each = m ? Math.min(180, Number(m[1])) : 30
    return sum + each * Math.max(1, i.days.length)
  }, 0)

const hours = (m: number) => (m % 60 === 0 ? `${m / 60}h` : m < 60 ? `${m} min` : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}`)

/**
 * Free time shrinks because of the new routine (RC8): said once, at the
 * check. The areas keep their place; weekdays get shorter pieces and the
 * longer ones go to the weekend. Nothing about any activity is known here.
 */
export const freeTimeLine = (o: { added: number; free: number; needed: number }): string | null => {
  if (o.added < 60 || o.free <= 0 || o.needed <= 0) return null
  const left = o.free - o.added
  if (left >= o.needed) return null
  return `The new things take about ${hours(Math.round(o.added / 15) * 15)} a week out of your free time. Your areas keep their place: weekdays get shorter pieces, and the longer ones go to the weekend.`
}

export const hhmm = (m: number): string => `${String(Math.floor((m % MIN) / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`
