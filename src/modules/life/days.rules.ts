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

const BIG = /\b(interviews?|exams?|viva|presentation|big day)\b/i
const PAUSE = /^(?:please\s+)?(?:pause\s+(?:everything|ally|all)|(?:there'?s\s+(?:a|an)\s+)?(?:family\s+)?emergency(?:\s+at\s+home)?|family\s+emergency\b.*)[.!]?$/i
const BACK = /^(?:i'?m|i\s+am)\s+back\b.{0,30}$|^(?:resume|unpause)(?:\s+ally)?[.!]?$/i
const WAITING = /^(?:i'?m\s+|i\s+am\s+|still\s+)?waiting\s+(?:on|for)\s+(.{3,160}?)[.!]?$/i
const NEVER = /^(?:please\s+)?(?:never|don'?t|do\s+not|stop)\s+(?:ever\s+)?suggest(?:ing)?\s+(.{2,80}?)(?:\s+(?:again|anymore|any\s+more|ever))?[.!]?$/i
const ALLOW = /^(?:you\s+can|it'?s\s+ok(?:ay)?\s+to|okay\s+to)\s+suggest\s+(.{2,80}?)(?:\s+again)?[.!]?$/i
const COMPARING =
  /\b(?:compar(?:e|ing)\s+(?:myself|me)\b|everyone(?:\s+else)?\s+is\s+(?:so\s+)?(?:ahead|far\s+ahead|doing\s+(?:so\s+)?better)|(?:others|my\s+friends|friends|everyone)\s+(?:are|is)\s+(?:so\s+)?(?:ahead|doing\s+better|earning\s+more|settled)|(?:i'?m|i\s+am)\s+(?:so\s+)?behind\s+(?:everyone|others|my\s+friends|my\s+batch))/i

const tidy = (s: string) => s.replace(/\s+/g, " ").replace(/[.!]+$/, "").trim()

export const daysSaid = (text: string, todayKey: string): DaysSaid | null => {
  const t = text.trim()
  if (!t || t.length > 200) return null
  if (PAUSE.test(t)) return { kind: "PAUSE" }
  if (BACK.test(t)) return { kind: "BACK" }
  let m: RegExpExecArray | null
  if ((m = ALLOW.exec(t))) return { kind: "ALLOW", title: tidy(m[1]!) }
  if ((m = NEVER.exec(t))) return { kind: "NEVER", title: tidy(m[1]!) }
  if ((m = WAITING.exec(t))) return { kind: "WAITING", title: tidy(m[1]!) }
  if (COMPARING.test(t)) return { kind: "COMPARING" }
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
