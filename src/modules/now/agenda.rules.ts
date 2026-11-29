/* =====================================================================
   What Ally says without being asked (ALLY.md: the moments, replacing the
   briefing, slot nudges, wrap-up and Sunday review of ADR 0027). Pure code
   and templates, no AI.

   - DUE: their own planned things, at the time they gave. They asked, so
     these come even at work or late, and on a busy day.
   - DUE (to-dos): one message for today's dated to-dos, when free time starts.
   - MORNING: once, at wake, when there is something today (their plans or
     due to-dos). Normal level and a normal day only. Nothing from before.
   - FREE: once, when free time starts, only when there is something to offer.
     Normal level and a normal day only. It asks "Low / Okay / Good" first;
     the phone then asks GET /now/free-pick for one thing that fits.
   At most three unasked (MORNING, FREE) a day. Backing off when they are
   ignored is on the phone (moment_backoff.dart), which sees what was answered.
   Silent, sick, travelling or on holiday: nothing. Reminders they set are
   separate and always come.
   ===================================================================== */
import { bigDayMorning } from "../life/days.rules.js"
import { toMin, type Block, type DayBlock, type Mode, type SuggestedBlock } from "./now.rules.js"

export type Proactivity = "NORMAL" | "QUIETER" | "SILENT"
export const PROACTIVITY: Proactivity[] = ["NORMAL", "QUIETER", "SILENT"]

export type AgendaKind = "MORNING" | "DUE" | "FREE"
export type AgendaActionId = "DONE" | "SKIP" | "LOW" | "OKAY" | "GOOD" | "BUSY"

export interface AgendaItem {
  key: string // stable per day and kind, so the phone replaces instead of duplicating
  kind: AgendaKind
  dayKey: string
  atMin: number // minutes after local midnight
  title: string
  body: string
  actions: { id: AgendaActionId; label: string }[]
  // The thing DONE / SKIP answer. ENTRY = one of their own planned things.
  sourceType?: "TASK" | "HABIT" | "PROJECT" | "ENTRY"
  sourceId?: string
  minutes?: number
  count?: number | null
}

export interface AgendaDayInput {
  dayKey: string
  weekday: number // 0 = Sunday
  nowMin: number // items at or before this are not sent; -1 plans the whole day
  isToday: boolean // done / left lists are only true for today
  blocks: DayBlock[]
  suggested: SuggestedBlock[]
  mode: Mode
  level: Proactivity
  busyUntilMin: number | null
  wrapUpAt: string | null // the person's own evening time (nightlyTime), if set
  due: { title: string; when: "today" | "tomorrow" }[]
  doneToday: string[]
  leftToday: string[]
  week: string[]
  // Their own planned things for the day, without those already done.
  own: { title: string; detail: string | null; topic: string; time: string | null }[]
  // What they are trying this week, if anything (life.rules.ts).
  trying?: string | null
  // A big day they named ("interview tomorrow"): that morning says only that (days.rules.ts).
  bigDay?: string | null
}

export const MAX_PER_DAY = 8

const fmt = (m: number): string => {
  const h = Math.floor(m / 60) % 24
  const mm = m % 60
  const h12 = h % 12 === 0 ? 12 : h % 12
  return `${h12}${mm ? `:${String(mm).padStart(2, "0")}` : ""} ${h < 12 ? "am" : "pm"}`
}

const list = (xs: string[], max = 3): string => {
  const shown = xs.slice(0, max)
  const more = xs.length - shown.length
  return `${shown.join(", ")}${more > 0 ? ` and ${more} more` : ""}`
}

export const wakeMin = (blocks: DayBlock[]): number => (blocks.length ? toMin(blocks[0]!.start) : 7 * 60)
export const sleepMin = (blocks: DayBlock[]): number => (blocks.length ? toMin(blocks[blocks.length - 1]!.end) : 23 * 60)

/** When their free time starts: the evening, else the night. */
const freeStart = (blocks: DayBlock[]): DayBlock | null => blocks.find((b) => b.block === "EVENING" && b.freeMinutes >= 15) ?? blocks.find((b) => b.block === "NIGHT" && b.freeMinutes >= 15) ?? null

const own = (topic: string, detail: string | null): string => [detail, topic === "Other" ? "" : topic].filter(Boolean).join(" · ")

export const agendaForDay = (d: AgendaDayInput): AgendaItem[] => {
  if (d.level === "SILENT" || d.mode === "SICK" || d.mode === "TRAVEL" || d.mode === "HOLIDAY" || !d.blocks.length) return []
  const done = (title: string) => ({ actions: [{ id: "DONE" as const, label: "Done" }], sourceType: "ENTRY" as const, sourceId: title })

  // Things with a time of their own, at that time.
  const items: AgendaItem[] = d.own
    .filter((p) => p.time)
    .slice(0, MAX_PER_DAY - 2)
    .map((p) => ({ key: `${d.dayKey}:DUE:${p.time}:${p.title}`, kind: "DUE", dayKey: d.dayKey, atMin: toMin(p.time!), title: p.title, body: own(p.topic, p.detail), ...done(p.title) }))

  const wake = wakeMin(d.blocks)
  const free = freeStart(d.blocks)
  const freeAt = free ? toMin(free.start) : null

  const dueToday = d.due.filter((x) => x.when === "today").map((x) => x.title)

  // A big day: the morning names it and nothing else unasked comes. Their own times still do.
  if (d.bigDay) {
    if (d.level === "NORMAL" || d.level === "QUIETER") {
      const m = bigDayMorning(d.bigDay)
      items.push({ key: `${d.dayKey}:MORNING`, kind: "MORNING", dayKey: d.dayKey, atMin: wake, title: m.title, body: m.body, actions: [] })
    }
    return items.filter((i) => i.atMin > d.nowMin).sort((a, b) => a.atMin - b.atMin).slice(0, MAX_PER_DAY)
  }

  // The morning card: today in a few lines. Never yesterday, numbers or a backlog.
  if (d.level === "NORMAL" && d.mode === "NORMAL" && !(d.busyUntilMin !== null && wake < d.busyUntilMin)) {
    const lines = [...d.own].sort((a, b) => (a.time ?? "99:99").localeCompare(b.time ?? "99:99")).map((p) => (p.time ? `${fmt(toMin(p.time))} ${p.title}` : p.title))
    if (dueToday.length) lines.push(`Due: ${list(dueToday, 2)}`)
    // A look in the morning makes the evening start easier: tonight's one thing, named early.
    const tonight = d.own.some((p) => !p.time) ? null : d.suggested.filter((b) => b.block === "EVENING" || b.block === "NIGHT").flatMap((b) => b.items)[0]?.title
    if (lines.length && tonight) lines.push(`Tonight, if you like: ${tonight}`)
    // A long free day (a weekend with no office): one loose shape, never a schedule.
    const shape = looseShape(d)
    if (shape) lines.unshift(shape)
    if (d.trying) lines.push(`Trying: ${d.trying}`)
    if (lines.length) {
      const more = lines.length - 3
      items.push({ key: `${d.dayKey}:MORNING`, kind: "MORNING", dayKey: d.dayKey, atMin: wake, title: "Good morning", body: [...lines.slice(0, 3), ...(more > 0 ? [`and ${more} more`] : [])].join("\n"), actions: [] })
    }
  }

  if (dueToday.length) {
    items.push({ key: `${d.dayKey}:DUE:TODOS`, kind: "DUE", dayKey: d.dayKey, atMin: freeAt ?? wake + 120, title: dueToday.length === 1 ? "Due today" : `${dueToday.length} things due today`, body: list(dueToday), actions: [] })
  }

  // Free time: once, and only when there is something to offer. It asks the
  // energy first (one tap); the answer brings one thing that fits (freepick.rules.ts).
  if (free && d.level === "NORMAL" && d.mode === "NORMAL" && !(d.busyUntilMin !== null && freeAt! < d.busyUntilMin)) {
    const planned = d.own.find((p) => !p.time)
    const picked = d.suggested.filter((b) => toMin(b.start) >= freeAt!).flatMap((b) => b.items)[0]
    if (planned ?? picked) {
      items.push({
        // A few minutes after any to-do message, so two don't arrive together.
        key: `${d.dayKey}:FREE`,
        kind: "FREE",
        dayKey: d.dayKey,
        atMin: freeAt! + (dueToday.length ? 10 : 0),
        title: `Free till ${fmt(sleepMin(d.blocks))}`,
        body: "How's your energy?",
        // Android shows three buttons at most. On a work day the third is
        // "Still at work" (tried once more later); otherwise "Good".
        actions: d.blocks.some((b) => b.block === "OFFICE") ? WORKDAY_ACTIONS : ENERGY_ACTIONS,
      })
    }
  }

  // Things due today come back once more before bed, gently, when there are any:
  // three moments a day at most (morning, free time, now), never a count (plan I2.4).
  const night = d.blocks.find((b) => b.block === "NIGHT")
  if (dueToday.length && night && toMin(night.start) > (freeAt ?? wake) + 90) {
    items.push({
      key: `${d.dayKey}:DUE:TODOS:NIGHT`,
      kind: "DUE",
      dayKey: d.dayKey,
      atMin: toMin(night.start),
      title: dueToday.length === 1 ? "Before bed, if you like" : `${dueToday.length} things, if you like`,
      body: `${list(dueToday)}. Or tomorrow; that's fine.`,
      actions: [],
    })
  }

  // Never more than three unasked a day (plan Part I3); what they asked for always comes.
  let unasked = 0
  return items
    .filter((i) => i.atMin > d.nowMin)
    .sort((a, b) => a.atMin - b.atMin)
    .filter((i) => !UNASKED.has(i.kind) || ++unasked <= MAX_UNASKED)
    .slice(0, MAX_PER_DAY)
}

/** A free day this long or more gets a loose shape in the morning. */
export const LOOSE_DAY_MINUTES = 240

/**
 * "A free day. A loose shape, if you like: X, then Y. The rest is yours."
 * Only on a weekend day with no office and at least 4 free hours, from two
 * different parts of the day; null otherwise.
 */
export const looseShape = (d: Pick<AgendaDayInput, "weekday" | "blocks" | "suggested" | "mode">): string | null => {
  if (d.mode !== "NORMAL" || (d.weekday !== 0 && d.weekday !== 6) || d.blocks.some((b) => b.block === "OFFICE")) return null
  if (d.blocks.reduce((n, b) => n + b.freeMinutes, 0) < LOOSE_DAY_MINUTES) return null
  const picks: string[] = []
  for (const b of d.suggested) {
    if (b.block === "NIGHT") continue
    const first = b.items.find((i) => !picks.includes(i.title))
    if (first) picks.push(first.title)
    if (picks.length === 2) break
  }
  if (picks.length < 2) return null
  return `A free day. A loose shape, if you like: ${picks[0]}, then ${picks[1]}. The rest is yours.`
}

export const MAX_UNASKED = 3
/** What Ally starts on its own; DUE is what they asked for. */
export const UNASKED: ReadonlySet<AgendaKind> = new Set(["MORNING", "FREE"])

const WORKDAY_ACTIONS: AgendaItem["actions"] = [
  { id: "LOW", label: "Low" },
  { id: "OKAY", label: "Okay" },
  { id: "BUSY", label: "Still at work" },
]

const ENERGY_ACTIONS: AgendaItem["actions"] = [
  { id: "LOW", label: "Low" },
  { id: "OKAY", label: "Okay" },
  { id: "GOOD", label: "Good" },
]
