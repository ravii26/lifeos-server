/* =====================================================================
   Days and words that change what Ally does, read by code (plan Part J:
   DS5, DS7, DS8, OF4, PP8, EM10). Pure; days.chat.ts acts on the result.

   - A big day ("interview tomorrow at 11", "exam on Friday"): that morning
     says only that, and nothing else is offered unasked that day.
   - Pause everything ("family emergency", "pause everything"): Ally goes
     quiet until "I'm back". Reminders they set themselves still come.
   - Waiting on someone ("waiting on the client's reply"): it comes back
     in three days, once, as a small to-do.
   - Never suggest X: X is never offered again, until "you can suggest X".
   - Comparing with others: what is theirs lately, never a lecture.
   - "It's raining" (MO6): today's outdoor things come as an indoor
     version or rest. Nothing is marked as not done.
   - A salary hike (MN4): kept as a win, and an offer to look at the money
     plan again: learning, never advice.
   - A course with its sections (LN5): the course becomes a goal and each
     section a milestone, in order.

   Each needs a clear opening or a clear phrase, so nothing else is taken
   by mistake; anything else returns null and the chat carries on.
   ===================================================================== */
import { parseWhen } from "../step/when.rules.js"

export type DaysSaid =
  | { kind: "BIGDAY"; title: string; dayKey: string }
  | { kind: "PAUSE" }
  | { kind: "BACK" }
  | { kind: "WAITING"; title: string }
  | { kind: "NEVER"; title: string }
  | { kind: "ALLOW"; title: string }
  | { kind: "COMPARING" }
  | { kind: "RAIN" }
  | { kind: "HIKE" }
  | { kind: "COURSE"; title: string; sections: string[] }
  | { kind: "INVEST" }
  | { kind: "CANT_SLEEP" }

const BIG = /\b(interviews?|exams?|viva|presentation|big day)\b/i
const PAUSE = /^(?:please\s+)?(?:pause\s+(?:everything|ally|all)|(?:there'?s\s+(?:a|an)\s+)?(?:family\s+)?emergency(?:\s+at\s+home)?|family\s+emergency\b.*)[.!]?$/i
const BACK = /^(?:i'?m|i\s+am)\s+back\b.{0,30}$|^(?:resume|unpause)(?:\s+ally)?[.!]?$/i
const WAITING = /^(?:i'?m\s+|i\s+am\s+|still\s+)?waiting\s+(?:on|for)\s+(.{3,160}?)[.!]?$/i
const NEVER = /^(?:please\s+)?(?:never|don'?t|do\s+not|stop)\s+(?:ever\s+)?suggest(?:ing)?\s+(.{2,80}?)(?:\s+(?:again|anymore|any\s+more|ever))?[.!]?$/i
const ALLOW = /^(?:you\s+can|it'?s\s+ok(?:ay)?\s+to|okay\s+to)\s+suggest\s+(.{2,80}?)(?:\s+again)?[.!]?$/i
const COMPARING =
  /\b(?:compar(?:e|ing)\s+(?:myself|me)\b|everyone(?:\s+else)?\s+is\s+(?:so\s+)?(?:ahead|far\s+ahead|doing\s+(?:so\s+)?better)|(?:others|my\s+friends|friends|everyone)\s+(?:are|is)\s+(?:so\s+)?(?:ahead|doing\s+better|earning\s+more|settled)|(?:i'?m|i\s+am)\s+(?:so\s+)?behind\s+(?:everyone|others|my\s+friends|my\s+batch))/i

const RAIN = /^(?:oh\s+|ugh,?\s+)?(?:it'?s|it\s+is|its)\s+(?:pouring|raining|rainy)(?:\s+(?:a\s+lot|heavily|outside|here|today|again|now))*[.!]?$|^(?:heavy\s+)?rain(?:ing)?\s+(?:outside|today|here|now)[.!]?$|^raining[.!]?$/i
const HIKE =
  /\b(?:got|received|getting|have)\s+(?:a\s+|the\s+|my\s+)?(?:salary\s+)?(?:hike|raise|increment|pay\s*rise)\b|\b(?:salary|pay|ctc)\s+(?:is\s+now|went\s+up|increased|got\s+hiked|hiked)\b|\bnew\s+(?:salary|ctc|package)\s+(?:is|of)\b/i
const COURSE = /^(?:i\s+)?(?:started|starting|began|begun|joined|enrolled\s+in|signed\s+up\s+for|taking|doing)\s+(?:a|an|the|this)?\s*(?:new\s+)?(?:online\s+)?course\b\s*(?:on|in|called|named|about)?\s*[:\-–—]?\s*([\s\S]{2,600})$|^course\s*[:\-–—]\s*([\s\S]{2,600})$/i

/** "React basics: hooks, state, routing" or a name, then one section a line. */
export const courseParts = (rest: string): { title: string; sections: string[] } => {
  const lines = rest.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  let title = lines[0] ?? ""
  let list: string[] = lines.slice(1)
  if (list.length < 2) {
    const m = /^(.{2,80}?)\s*(?::|—|–|\s-\s|\bwith\s+(?:sections?|modules?|chapters?|parts?)\b:?)\s*(.+)$/i.exec(title)
    if (m) {
      title = m[1]!
      list = m[2]!.split(/\s*(?:,|;|\band\b|\bthen\b)\s*/i)
    }
  }
  const clean = (x: string) => x.replace(/^\s*(?:\d+[.)]|[-•*]|(?:section|module|chapter|part|week)\s*\d+\s*[:.\-–]?)\s*/i, "").replace(/[.!]+$/, "").trim()
  const sections = [...new Set(list.map(clean).filter((x) => x.length >= 2 && x.length <= 120))].slice(0, 12)
  title = clean(title).replace(/^(?:on|in|called|about)\s+/i, "")
  return { title: title.charAt(0).toUpperCase() + title.slice(1), sections: sections.map((x) => x.charAt(0).toUpperCase() + x.slice(1)) }
}

/** Outdoor things, which rain turns into an indoor version. */
const OUTDOOR = /\b(?:run|runs|running|jog|jogging|walk|walking|cycle|cycling|ride|bike|outdoors?|outside|park|hike|trek|swim|football|cricket|badminton|tennis|terrace)\b/i
export const outdoorThing = (title: string): boolean => OUTDOOR.test(title)

/** What a rainy day offers instead, in words that never count anything against them. */
export const rainVersion = (title: string, minutes: number | null) => ({
  title: `${title}, indoors`,
  minutes: Math.min(minutes ?? 15, 15),
  minimum: "A few minutes of moves at home, or rest. Both count.",
})

export const rainReply = (outdoor: string[]): string =>
  outdoor.length
    ? `Rain, then. ${outdoor.slice(0, 2).join(" and ")} can be an indoor version today: about 15 minutes at home, or rest. Both count.`
    : "Rain, then. Nothing outdoors was planned, so today stays as it is."

/* The day after a big effort (RC11): an hour or more in one area yesterday,
   so today's things in that area come lighter, about half as long. General:
   "the run becomes a walk" for anyone, in any area. */
export const BIG_EFFORT_MINUTES = 60

export const afterBigEffort = (yesterdayMinutes: number): boolean => yesterdayMinutes >= BIG_EFFORT_MINUTES

export const lighterSize = (minutes: number | null): number => Math.max(10, Math.round(((minutes ?? 30) / 2) / 5) * 5)

/* "Should I buy this stock?" (MN3): never advice. How to think about it,
   in plain words, and the person decides. */
const INVEST_Q =
  /\b(?:should|shall|can|do)\s+i\s+(?:buy|sell|invest\s+in|put\s+(?:my\s+)?money\s+in(?:to)?)\b.{0,80}\b(?:stocks?|shares?|crypto|bitcoin|coins?|mutual\s+funds?|funds?|sips?|ipo|nifty|sensex|etfs?)\b|\b(?:which|what)\s+(?:stock|share|crypto|coin|fund|ipo)s?\s+(?:should|to)\s+(?:i\s+)?(?:buy|invest)/i

export const investReply = (): string =>
  "I won't tell you what to buy or sell; that's yours to decide, and a registered adviser can help with that. What helps first: an emergency fund before investing, money you won't need for a few years, and knowing what you're buying in one sentence. Want one basics piece on that this week?"

/* "Can't sleep" (NT3): put the worries on paper, then they can wait. */
const CANT_SLEEP = /^(?:i\s+)?(?:can'?t|cannot|couldn'?t|unable\s+to)\s+sleep\b.{0,60}$|^(?:not\s+able\s+to\s+sleep|still\s+awake|mind\s+(?:is\s+)?racing)\b.{0,60}$/i

export const cantSleepReply = (): string =>
  "Put whatever's going round on paper: You → Everything else → Private keeps it on this phone only; it is never sent. Then it can wait for the morning. Nothing else is asked tonight."

export const hikeReply = (): string =>
  "Congratulations, that's yours: kept as a win. When you like, we can look at your money plan again: what goes to savings first, and one basics piece a week to learn. Say \"plan my money\" when you're ready. I'll only explain, never tell you what to buy."

const tidy = (s: string) => s.replace(/\s+/g, " ").replace(/[.!]+$/, "").trim()

export const daysSaid = (text: string, todayKey: string): DaysSaid | null => {
  const t = text.trim()
  if (!t || (t.length > 200 && !/course/i.test(t.slice(0, 60))) || t.length > 700) return null
  if (PAUSE.test(t)) return { kind: "PAUSE" }
  if (BACK.test(t)) return { kind: "BACK" }
  let m: RegExpExecArray | null
  if ((m = ALLOW.exec(t))) return { kind: "ALLOW", title: tidy(m[1]!) }
  if ((m = NEVER.exec(t))) return { kind: "NEVER", title: tidy(m[1]!) }
  if ((m = WAITING.exec(t))) return { kind: "WAITING", title: tidy(m[1]!) }
  if (COMPARING.test(t)) return { kind: "COMPARING" }
  if (RAIN.test(t)) return { kind: "RAIN" }
  if (INVEST_Q.test(t)) return { kind: "INVEST" }
  if (CANT_SLEEP.test(t) && !/[?]\s*$/.test(t) && !/\b(?:what|how|why)\b/i.test(t)) return { kind: "CANT_SLEEP" }
  if (HIKE.test(t) && !/\?\s*$/.test(t) && !/^(?:how|what|should|can|when|will)\b/i.test(t)) return { kind: "HIKE" }
  if ((m = COURSE.exec(text.trim()))) {
    const c = courseParts((m[1] ?? m[2] ?? "").trim())
    if (c.title.length >= 2 && c.title.length <= 80) return { kind: "COURSE", title: c.title, sections: c.sections }
  }
  // A big day: a short statement with the day in it, never a question.
  if (BIG.test(t) && !/\?\s*$/.test(t) && t.split(/\s+/).length <= 14 && !/^(?:how|what|when|should|can|help|prepare|prep)\b/i.test(t)) {
    const w = parseWhen(t, todayKey)
    if (!w.dueKey || w.dueKey < todayKey) return null
    const title = tidy(w.rest.replace(/^(?:big\s+day\s*[:\-–]\s*)/i, "").replace(/^(?:i\s+have|i'?ve\s+got|got|there'?s|have|my)\s+(?:an?\s+|the\s+|my\s+)?/i, ""))
    if (title.length < 3) return null
    return { kind: "BIGDAY", title: title.charAt(0).toUpperCase() + title.slice(1), dayKey: w.dueKey }
  }
  return null
}

const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()

/** Never offered: anything whose title has one of the "never suggest" words in it. */
export const neverOffered = (title: string, never: string[]): boolean => {
  const t = ` ${plain(title)} `
  return never.some((n) => {
    const p = plain(n)
    return p.length >= 3 && t.includes(` ${p} `)
  })
}

/** "Any word on the client's reply?": what comes back, in three days. */
export const waitingTitle = (title: string): string => `Any word on ${title.replace(/^(?:the\s+)?/i, (s) => s.toLowerCase())}?`

export const WAIT_DAYS = 3

/** What's theirs lately, for a comparing moment: wins only, newest first, three at most. */
export const comparingReply = (wins: string[]): string => {
  const mine = [...new Set(wins.map((w) => w.trim()).filter(Boolean))].slice(0, 3)
  const open = "Their highlights aren't your whole story, and they aren't theirs either."
  if (!mine.length) return `${open} Nothing to prove today. One small thing of your own is plenty.`
  return `${open} Here's yours lately:\n${mine.map((w) => `• ${w}`).join("\n")}`
}

/** The morning of a big day: only that. */
export const bigDayMorning = (title: string): { title: string; body: string } => ({
  title: `Today: ${title}`,
  body: "Just this today. Nothing else from me. Go well.",
})
