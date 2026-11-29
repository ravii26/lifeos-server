/* =====================================================================
   Moments said in a sentence (plan Part J): different days, feelings and
   big life changes. Each is a clear phrase, read by code, that sets one of
   the existing day modes for a while (with Undo) and answers in wins-only
   words. Anything else returns null and chat carries on.

   - Rest weekend (WE5), long weekend or holiday (WE6), a festival (DS4),
     a family event (WE3), an office crunch (DS6), pain or an injury (DS2,
     GY7), travelling (GY11), out with friends tonight (FR8), working from
     home (OF10).
   - Feelings: lonely (EM7), frustrated after work (EM8), guilt about free
     time (EM9), the past relationship and a breakup (EM4, LC4).
   - Life changes: a new job (LC1), moving city (LC2), a new relationship
     (LC3), a family wedding to prepare (LC5), losing a job (LC7), a
     promotion (LC8). "Who should I call?" (PP5).

   Modes: BUSY means only the smallest versions are offered; HOLIDAY is the
   lighter holiday shape; SICK asks nothing; TRAVEL is the travel shape.
   Never medical advice, never "behind", nothing counted against anyone.
   ===================================================================== */
import { parseWhen } from "../step/when.rules.js"
import { addDays, daysBetween } from "./life.rules.js"

export type Mode = "BUSY" | "SICK" | "TRAVEL" | "HOLIDAY"

export interface Moment {
  kind: string
  mode?: Mode
  untilKey?: string
  /** Quiet for the rest of today, as "HH:MM" (the "Still at work" pause). */
  quietUntil?: string
  /** Kept as a win. */
  win?: string
  /** Small first steps made into to-dos, with Undo. */
  steps?: string[]
  /** Asks the people list for 1 to 3 names. */
  people?: boolean
  reply: string
}

const weekdayOf = (key: string) => new Date(`${key}T00:00:00Z`).getUTCDay()

/** The Sunday ending this weekend (today when it is Sunday). */
const sundayOf = (key: string) => addDays(key, (7 - weekdayOf(key)) % 7)

/** A day named in the sentence, if it is today or later and within 60 days. */
const dayIn = (t: string, todayKey: string): string | null => {
  const w = parseWhen(t, todayKey)
  if (!w.dueKey || w.dueKey < todayKey || daysBetween(todayKey, w.dueKey) > 60) return null
  return w.dueKey
}

const words = (key: string, todayKey: string) => {
  const d = daysBetween(todayKey, key)
  if (d <= 0) return "today"
  if (d === 1) return "tomorrow"
  return ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][weekdayOf(key)]!
}

// A question goes to the rest of chat; "can't stop thinking…" is not one.
const Q = /\?\s*$|^(?:how|what|why|should|can(?!['’]?t)|could(?!n['’]?t)|is\s+it|do\s+i)\b/i

export const momentSaid = (text: string, todayKey: string): Moment | null => {
  const t = text.trim()
  if (!t || t.length > 220) return null
  const asking = Q.test(t)

  if (/^who\s+(?:should|can|could)\s+i\s+(?:call|talk\s+to|message|text)\b/i.test(t)) {
    return { kind: "WHO_TO_CALL", people: true, reply: "" }
  }
  if (asking) return null

  // ---- days ----
  if (/\b(?:lazy|rest|slow|off)\s+weekend\b|\btaking\s+(?:the\s+)?weekend\s+off\b|\bweekend\s+off\b/i.test(t)) {
    const until = sundayOf(todayKey)
    return { kind: "REST_WEEKEND", mode: "HOLIDAY", untilKey: until, reply: "A rest weekend. No nudges until Monday; reminders you set yourself still come. Nothing to catch up on after." }
  }
  if (/\b(?:long\s+weekend|on\s+(?:a\s+)?(?:holiday|vacation|leave)|(?:holiday|vacation|leave)\s+(?:till|until|from|for)|taking\s+(?:a\s+few\s+days|leave|time)\s+off)\b/i.test(t)) {
    const until = dayIn(t, todayKey) ?? addDays(todayKey, 3)
    return { kind: "HOLIDAY", mode: "HOLIDAY", untilKey: until, reply: `Holiday until ${words(until, todayKey)}: lighter days, more rest, and at most one optional thing a day from what you're pushing.` }
  }
  if (/\b(?:diwali|holi|eid|navratri|christmas|uttarayan|makar\s+sankranti|raksha\s*bandhan|rakhi|ganesh\s+chaturthi|durga\s+puja|pongal|onam|lohri|festival)\b/i.test(t)) {
    const until = dayIn(t, todayKey) ?? todayKey
    return { kind: "FESTIVAL", mode: "HOLIDAY", untilKey: until, reply: "Festival time: family first. Nothing is pushed, and food hints pause. Enjoy it." }
  }
  if (/\b(?:family\s+(?:function|event|gathering|dinner|lunch|puja|get-?together)|relatives\s+(?:are\s+)?(?:coming|visiting|over)|guests\s+(?:are\s+)?(?:coming|at\s+home)|(?:a\s+)?wedding\s+to\s+attend|attending\s+a\s+wedding)\b/i.test(t)) {
    return { kind: "FAMILY_EVENT", quietUntil: "23:30", reply: "Family time. Suggestions pause for the rest of today; anything you set yourself still comes." }
  }
  if (/\b(?:office|work)\s+crunch\b|\b(?:deadline|release|launch|audit)\s+week\b|\b(?:crazy|insane|heavy|hectic|packed)\s+(?:week|few\s+days)\s+(?:at|of)\s+work\b|\bswamped\s+(?:at|with)\s+work\b/i.test(t)) {
    const until = dayIn(t, todayKey) ?? addDays(todayKey, 3)
    return { kind: "CRUNCH", mode: "BUSY", untilKey: until, reply: `A heavy stretch at work. Until ${words(until, todayKey)}, every area asks only its smallest version. Nothing counts against you; it all picks up again after.` }
  }
  if (/\b(?:back|knee|ankle|shoulder|neck|wrist)\s+(?:pain|is\s+hurting|hurts)\b|\b(?:hurt|injured|sprained|twisted|pulled)\s+(?:my\s+)?(?:back|knee|ankle|shoulder|neck|wrist|a\s+muscle|muscle)\b|\b(?:i'?m|i\s+am|got)\s+injured\b/i.test(t)) {
    return {
      kind: "INJURY",
      mode: "SICK",
      untilKey: addDays(todayKey, 1),
      reply: "Rest it. Workouts pause for two days; a gentle walk is fine if it feels okay. See a doctor if the pain is sharp, spreading, or lasts more than a few days.",
    }
  }
  if (/\b(?:travell?ing|on\s+a\s+(?:trip|work\s+trip)|out\s+of\s+(?:town|station)|away\s+(?:till|until|for))\b/i.test(t)) {
    const until = dayIn(t, todayKey) ?? addDays(todayKey, 3)
    return { kind: "TRAVEL", mode: "TRAVEL", untilKey: until, reply: `Travelling until ${words(until, todayKey)}. Nothing about the usual routine is asked; if you like, 15 minutes of bodyweight moves in the room count.` }
  }
  if (/\b(?:out|going\s+out|dinner|drinks|movie)\s+with\s+(?:friends|the\s+gang|colleagues|my\s+friends)\b|\bgoing\s+out\s+tonight\b/i.test(t)) {
    return { kind: "OUT", quietUntil: "23:59", reply: "Enjoy. Nothing from me tonight." }
  }
  if (/\b(?:working\s+from\s+home|wfh)\b/i.test(t)) {
    return { kind: "WFH", reply: "Same quiet work hours. The gaps are at home today, so a small home thing can fit in one." }
  }

  // ---- feelings ----
  if (/\b(?:feel(?:ing)?\s+(?:so\s+|really\s+|very\s+)?lonely|lonely\s+(?:tonight|today|evening)|no\s+one\s+to\s+talk\s+to|all\s+alone\s+(?:tonight|today))\b/i.test(t)) {
    return { kind: "LONELY", people: true, reply: "" }
  }
  if (/\b(?:frustrated|fed\s+up|pissed\s+off|so\s+annoyed|irritated)\b.{0,40}\b(?:work|office|today|boss|manager)\b|\b(?:bad|terrible|awful)\s+day\s+at\s+(?:work|office)\b/i.test(t)) {
    return { kind: "FRUSTRATED", reply: "That sounds like a lot. A walk or ten minutes of moving first, before anything else. Then the evening's yours." }
  }
  if (/\b(?:wasted|killed)\s+(?:my\s+|the\s+)?(?:whole\s+|entire\s+)?(?:evening|day|free\s+time|weekend|time)\b|\bdid\s+nothing\s+(?:today|all\s+day|this\s+evening)\b|\bfeel(?:ing)?\s+guilty\s+(?:about|for)\s+(?:not|wasting|scrolling)\b/i.test(t)) {
    return { kind: "GUILT", reply: "Rest happened, and that counts too. Tomorrow's first thing is ready on Now in the morning; nothing to make up." }
  }
  if (/\b(?:broke\s+up|break-?up|we\s+split|she\s+left\s+me|he\s+left\s+me|(?:keep|keeps)\s+thinking\s+about\s+(?:my\s+)?ex|miss(?:ing)?\s+my\s+ex|can'?t\s+stop\s+thinking\s+about\s+(?:her|him|my\s+ex))\b/i.test(t)) {
    return {
      kind: "HEART",
      mode: "BUSY",
      untilKey: addDays(todayKey, 14),
      reply:
        "I'm sorry. That's heavy, and it takes time. For the next two weeks Ally keeps things light: only the smallest version of anything. Writing it out helps some people (You → Private stays on this phone). Say \"back to normal\" whenever you want.",
    }
  }

  // ---- life changes ----
  if (/\b(?:got|accepted|landed|joined|starting|start)\s+(?:a\s+|the\s+|my\s+)?new\s+(?:job|role|company)\b|\bgot\s+the\s+(?:job|offer)\b|\bjoining\s+(?:a\s+new\s+company|[A-Z][\w&.-]+)\s+(?:on|from|next)\b/i.test(t)) {
    return {
      kind: "NEW_JOB",
      win: "A new job",
      reply:
        "Congratulations, kept as a win. Once you know the new hours, say them once (\"from tomorrow: wake 7, office 10 to 7\") and Ally re-learns your day; it watches your nights by itself. Then we can look at what to push next.",
    }
  }
  if (/\b(?:moving|shifting|relocating|moved|shifted)\s+(?:to|into)\s+(?:a\s+new\s+city|[A-Z][a-z]+|a\s+new\s+(?:flat|house|place))\b/i.test(t)) {
    return {
      kind: "MOVING",
      mode: "BUSY",
      untilKey: addDays(todayKey, 14),
      steps: ["Find a grocery shop near the new place", "Update your address at the bank", "Find a walking route or a gym nearby", "Try the new commute once"],
      reply: "A move is a lot. The next two weeks stay light (smallest versions only), and four small setup steps are on your list.",
    }
  }
  if (/\b(?:started\s+dating|in\s+a\s+(?:new\s+)?relationship|got\s+a\s+(?:girlfriend|boyfriend|partner)|seeing\s+someone)\b/i.test(t)) {
    return { kind: "NEW_RELATIONSHIP", reply: "That's lovely. Kept between us. If your evenings change, Ally will notice and plan around them." }
  }
  if (/\b(?:preparing\s+for|planning|organi[sz]ing)\s+(?:my\s+|a\s+|the\s+)?(?:\w+'?s\s+)?wedding\b|\bwedding\s+in\s+the\s+family\b/i.test(t)) {
    const until = dayIn(t, todayKey) ?? addDays(todayKey, 30)
    return {
      kind: "WEDDING_PREP",
      mode: "BUSY",
      untilKey: until,
      steps: ["Make the wedding list: what's needed and who does it", "Book what must be booked first"],
      reply: `Until ${until === addDays(todayKey, 30) ? "about a month from now" : words(until, todayKey)}, other areas ask only their smallest version, and the wedding gets two first steps on your list.`,
    }
  }
  if (/\b(?:lost\s+my\s+job|laid\s+off|got\s+fired|was\s+fired|got\s+let\s+go|been\s+let\s+go)\b/i.test(t)) {
    return {
      kind: "JOB_LOSS",
      mode: "BUSY",
      untilKey: addDays(todayKey, 7),
      reply:
        "I'm sorry. That's a shock, and it says nothing about what you're worth. This week stays light. When you're ready, say \"plan my job search\" and we'll make it small steps, with money basics alongside.",
    }
  }
  if (/\b(?:got|been)\s+(?:a\s+)?promot(?:ed|ion)\b|\bi'?m\s+promoted\b/i.test(t)) {
    return { kind: "PROMOTION", win: "A promotion", reply: "Congratulations, that's yours: kept as a win. When you like, look at your areas again (Life): what to push now might be different." }
  }
  return null
}

/** Up to three people to call, longest since you spoke first, with why. */
export const peopleToCall = (people: { name: string; lastKey: string | null }[], todayKey: string, n = 3): { name: string; why: string }[] =>
  people
    .filter((p) => p.lastKey)
    .sort((a, b) => a.lastKey!.localeCompare(b.lastKey!))
    .slice(0, n)
    .map((p) => {
      const d = daysBetween(p.lastKey!, todayKey)
      return { name: p.name, why: d >= 14 ? `about ${Math.round(d / 7)} weeks since you spoke` : d <= 1 ? "you spoke recently" : `${d} days since you spoke` }
    })

export const callReply = (kind: "LONELY" | "WHO_TO_CALL", people: { name: string; why: string }[]): string => {
  const list = people.length ? people.map((p) => `• ${p.name}: ${p.why}`).join("\n") : ""
  if (kind === "WHO_TO_CALL") {
    return people.length ? `A few people you could call:\n${list}` : "Ally doesn't know your people yet. Add someone in Library → People, with when you last spoke."
  }
  return people.length
    ? `Evenings like this happen to everyone. Someone you could call:\n${list}\nOr a short walk outside, around people, helps too.`
    : "Evenings like this happen to everyone. A call to someone you like, or a short walk outside around people, helps. Nothing else is asked tonight."
}
