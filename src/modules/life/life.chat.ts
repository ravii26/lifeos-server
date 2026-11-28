// Chat words for the life page, by code: "idea: …", "win: …", "try: …", "rule: …".
// A clear opening is needed, so nothing else is ever taken by mistake.

import { keepRule, keepWin, parkIdea, startTry } from "./life.service.js"

const OPENING = /^(idea|win|try|trying|rule)\s*[:\-–]\s*(.+)$/is

export const lifeSaid = (text: string): { kind: "IDEA" | "WIN" | "TRY" | "RULE"; title: string } | null => {
  const m = OPENING.exec(text.trim())
  const title = m?.[2]?.replace(/\s+/g, " ").replace(/[.]+$/, "").trim()
  if (!m || !title || title.length < 2) return null
  const w = m[1]!.toLowerCase()
  return { kind: w === "idea" ? "IDEA" : w === "win" ? "WIN" : w === "rule" ? "RULE" : "TRY", title: title.slice(0, 200) }
}

export const lifeChat = async (userId: string, text: string) => {
  const said = lifeSaid(text)
  if (!said) return null
  let reply: string
  let kept: { id: string; activityId: string | null }
  if (said.kind === "IDEA") {
    const p = await parkIdea(userId, said.title)
    kept = p
    reply = `Parked: ${said.title}. I'll bring it back ${/^\w{3} \d/.test(p.when) ? `on ${p.when}` : p.when}. Nothing to do until then.`
  } else if (said.kind === "WIN") {
    kept = await keepWin(userId, said.title)
    reply = `Kept as a win: ${said.title}.`
  } else if (said.kind === "RULE") {
    kept = await keepRule(userId, said.title)
    reply = `Kept as one of your rules: ${said.title}.`
  } else {
    kept = await startTry(userId, said.title, text)
    reply = `Trying it for a week: ${said.title}. On day 7 I'll ask once if it's worth keeping.`
  }
  return { role: "ASSISTANT" as const, reply, actions: [{ type: "RECORDED" as const, id: kept.id, title: said.title, topic: "Other", activityId: kept.activityId ?? undefined }], usedAi: false }
}
