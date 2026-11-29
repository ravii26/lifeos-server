/* =====================================================================
   "Delete my gym plan", "remove the shop list", "delete everything I gave
   you": which of the things a person gave Ally they mean. Rules only, any
   subject. Account and data deletion are never matched here.
   ===================================================================== */

export type Forget = { all: true } | { all: false; words: string[] }

const VERB = /^(?:please\s+|can you\s+|ok(?:ay)?\s+)?(?:delete|remove|clear|forget|erase)\s+(.+?)(?:\s+please)?\s*[.!]*$/i
const ALL = /^(?:(?:everything|all)(?:\s+(?:the\s+)?(?:things|stuff))?\s+(?:that\s+)?i(?:'ve| have)?\s+(?:gave|given|saved|shared|uploaded)(?:\s+(?:to\s+)?you)?|(?:all\s+(?:of\s+)?)?(?:my|the)\s+(?:saved\s+)?plans|all\s+plans)$/i
const KIND = /\b(plan|plans|timetable|schedule|routine list|list|chart|syllabus)\b/i
const FILLER = new Set(["my", "the", "this", "that", "saved", "old", "all", "of", "i", "gave", "you", "plan", "plans", "timetable", "schedule", "list", "chart", "syllabus", "routine"])

const words = (s: string): string[] => s.toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean)

export const forgetAsked = (text: string): Forget | null => {
  const target = VERB.exec(text.trim())?.[1]?.trim()
  if (!target) return null
  if (ALL.test(target)) return { all: true }
  if (!KIND.test(target)) return null
  // Reminders, habits, goals and areas have their own words (assistant.manage).
  if (/\b(reminder|habit|goal|area|task|to-?do|note|account|data)s?\b/i.test(target)) return null
  const subject = words(target).filter((w) => !FILLER.has(w))
  return subject.length ? { all: false, words: subject } : null
}

export interface Kept {
  topic: string
  title: string
  detail: string | null
  sourceId: string | null
}

/**
 * Everything that came with a thing of that name: when the words are found in
 * one item of something they gave, the whole of it goes (a "gym plan" is all
 * its days, not only the line that says gym).
 */
export const matching = <T extends Kept>(entries: T[], subject: string[]): T[] => {
  const has = (e: Kept) => {
    const there = new Set(words(`${e.topic} ${e.title} ${e.detail ?? ""}`))
    return subject.every((w) => there.has(w))
  }
  const hit = entries.filter(has)
  const topics = new Set(hit.map((e) => e.topic.toLowerCase()).filter((t) => t !== "other"))
  const sources = new Set(hit.map((e) => e.sourceId).filter(Boolean))
  return entries.filter((e) => hit.includes(e) || topics.has(e.topic.toLowerCase()) || (e.sourceId !== null && sources.has(e.sourceId)))
}
