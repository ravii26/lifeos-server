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
  /** A future event: kept, offered a week before, and (a family one) a quiet day. */
  event?: { title: string; dayKey: string; readyKey: string; family: boolean }
  /** A small routine made for them, with Undo. */
  routine?: { title: string; weekly: number }
  /** A goal's target that changed: the words before and after. */
  target?: { from: string; to: string }
  reply: string
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]

/** "in Jan", "in January": the first of that month, the next one to come. */
const monthIn = (t: string, todayKey: string): string | null => {
  const m = /\bin\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\b/i.exec(t)
  if (!m) return null
  const mon = MONTHS.indexOf(m[1]!.toLowerCase().slice(0, 3))
  const [y, mm] = todayKey.split("-").map(Number) as [number, number]
  const year = mon + 1 > mm ? y : y + 1
  return `${year}-${String(mon + 1).padStart(2, "0")}-01`
}

const longDate = (key: string) => new Date(`${key}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" })

/** "Rahul's sister's wedding in Jan" → "Rahul's sister's wedding". */
const eventTitle = (t: string) => {
  const s = t
    .replace(/\b(?:on|in|this|next)\s+(?:\d{1,2}\s+)?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*(?:\s+\d{1,2})?\b.*$/i, "")
    .replace(/\b(?:on|this|next)\s+(?:mon|tues|wednes|thurs|fri|satur|sun)day\b.*$/i, "")
    .replace(/\b(?:on|this|next)\s+\d{1,2}(?:st|nd|rd|th)?\b.*$/i, "")
    .replace(/\b(?:tomorrow|next\s+week)\b.*$/i, "")
    .replace(/^(?:there'?s|there\s+is|we\s+have|i\s+have|have|got)\s+(?:a|an|the)?\s*/i, "")
    .replace(/[.!,\s]+$/, "")
    .trim()
  return s.charAt(0).toUpperCase() + s.slice(1)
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
  const later = (dayIn(t, todayKey) ?? todayKey) > todayKey
  if (!later && /\b(?:family\s+(?:function|event|gathering|dinner|lunch|puja|get-?together)|relatives\s+(?:are\s+)?(?:coming|visiting|over)|guests\s+(?:are\s+)?(?:coming|at\s+home)|(?:a\s+)?wedding\s+to\s+attend|attending\s+a\s+wedding)\b/i.test(t)) {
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

  // ---- a future event, someone's or the family's (CP9, PP6) ----
  const ev = /\b(wedding|reception|engagement|puja|pooja|function|ceremony|anniversary|housewarming|naming\s+ceremony|sangeet|haldi|mehndi)\b/i.exec(t)
  if (ev && !/\b(?:to\s+attend|attending|today|tonight)\b/i.test(t) && !/\b(?:preparing|planning|organi[sz]ing)\b/i.test(t)) {
    const day = dayIn(t, todayKey) ?? monthIn(t, todayKey)
    if (day && day > todayKey) {
      const title = eventTitle(t)
      const family = /\b(?:family|mom|mum|maa|mother|dad|papa|father|sister|brother|cousin|uncle|aunt|chacha|mama|mami|nani|dada|dadi|our|home)\b/i.test(t)
      const ready = addDays(day, -7) > todayKey ? addDays(day, -7) : todayKey
      return {
        kind: "EVENT",
        event: { title, dayKey: day, readyKey: ready, family },
        reply: `Kept: ${title}, ${longDate(day)}. ${ready > todayKey ? `On ${longDate(ready)} Ally asks once if anything needs getting ready.` : "Anything to get ready is on your list."}${family ? " That day, nothing else is suggested." : ""}`,
      }
    }
  }

  // ---- feelings ----
  if (/\b(?:new\s+city|new\s+place|don'?t\s+know\s+anyone\s+here|no\s+friends\s+here)\b/i.test(t) && /\b(?:lonely|alone|no\s+one|don'?t\s+know\s+anyone|no\s+friends)\b/i.test(t)) {
    return { kind: "LONELY_NEW_CITY", people: true, reply: "" }
  }
  if (/\b(?:feel(?:ing)?\s+(?:so\s+|really\s+|very\s+)?lonely|lonely\s+(?:tonight|today|evening)|no\s+one\s+to\s+talk\s+to|all\s+alone\s+(?:tonight|today))\b/i.test(t)) {
    return { kind: "LONELY", people: true, reply: "" }
  }

  // ---- money basics, a little each week (MN1) ----
  if (/\b(?:learn|teach\s+me|understand)\s+(?:the\s+)?(?:basics\s+of\s+)?(?:money|personal\s+finance|investing|finance)(?:\s+basics)?\b|\bplan\s+my\s+money\b|\bmoney\s+basics\b/i.test(t)) {
    return {
      kind: "MONEY_BASICS",
      routine: { title: "One money basics piece, 10 min", weekly: 1 },
      reply: "One short money basics piece a week, in free time: emergency fund first, then what an index fund is, then how SIPs work. Learning only; Ally never tells you what to buy.",
    }
  }

  // ---- a target that changed (GL10) ----
  const tc = /\b(?:target|goal)\b.{0,40}?\bfrom\s+(\S+(?:\s+(?:lpa|k|kg|km|lakh|l))?)\s+to\s+(\S+(?:\s+(?:lpa|k|kg|km|lakh|l))?)/i.exec(t) ?? /\b(?:target|goal)\b.{0,40}?\b(\d[\d.,]*)\s*(?:→|->|to)\s*(\d[\d.,]*)\b/i.exec(t)
  if (tc) return { kind: "TARGET", target: { from: tc[1]!.replace(/[.!]$/, ""), to: tc[2]!.replace(/[.!]$/, "") }, reply: "" }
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
        "I'm sorry. That's heavy, and it takes time. For the next two weeks Ally keeps things light: only the smallest version of anything. Writing it out helps some people (You → Everything else → Private stays on this phone). Say \"back to normal\" whenever you want.",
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

export const callReply = (kind: "LONELY" | "WHO_TO_CALL" | "LONELY_NEW_CITY", people: { name: string; why: string }[]): string => {
  const list = people.length ? people.map((p) => `• ${p.name}: ${p.why}`).join("\n") : ""
  if (kind === "LONELY_NEW_CITY") {
    // People first in a new city (XP4): a call home, and one place to meet people.
    return `A new city is lonely at first; that's normal. Two small things: a call home tonight${people.length ? ` (${people[0]!.name}?)` : ""}, and one meetup, class or club this week, around something you already like. Ally can put the second on your list if you say which.`
  }
  if (kind === "WHO_TO_CALL") {
    return people.length ? `A few people you could call:\n${list}` : "Ally doesn't know your people yet. Add someone in Library → People, with when you last spoke."
  }
  return people.length
    ? `Evenings like this happen to everyone. Someone you could call:\n${list}\nOr a short walk outside, around people, helps too.`
    : "Evenings like this happen to everyone. A call to someone you like, or a short walk outside around people, helps. Nothing else is asked tonight."
}
