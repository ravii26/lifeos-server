// Work said in a sentence, by the name of a goal or project (plan Part J):
// - "orqaa: payment report by thu" (OF1): filed under the goal or project of
//   that name, with its day, Undo, and no question.
// - "Orqaa is priority 1 now" (OF5): its open steps come first on Now. An area
//   of that name is left to the season chat ("make X my focus").
// Code only; anything not matching a name of theirs returns null.

import prisma from "../../lib/prisma.js"
import { getUserNow } from "../../lib/rag.js"
import { dateFromKey } from "../../shared/utils/time.util.js"
import { recordActivity, type UndoPayload } from "../activity/activity.service.js"
import { parseWhen } from "../step/when.rules.js"
import { OTHER_TOPIC } from "../entry/entry.rules.js"

const FILE = /^([A-Za-z][\w .&'-]{1,30}?)\s*:\s*(.{3,200})$/
const PRIORITY = /^(?:please\s+)?(?:make\s+(?:my\s+|the\s+)?(.+?)\s+(?:my\s+|the\s+)?(?:top|first|number\s+one)\s+priority|(?:my\s+|the\s+)?(.+?)\s+is\s+(?:my\s+|the\s+)?(?:top\s+|first\s+)?priority(?:\s*(?:1|one|#1|no\.?\s*1|number\s+one))?)(?:\s+now)?[.!]?$/i

const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()

const said = (reply: string, actions: { type: "RECORDED"; id: string; title: string; topic: string; activityId?: string }[] = []) => ({
  role: "ASSISTANT" as const,
  reply,
  actions,
  usedAi: false,
})

/** A goal or project whose name is exactly these words (ignoring case and marks). */
const named = async (userId: string, name: string) => {
  const n = plain(name)
  if (n.length < 2) return null
  const [goals, projects] = await Promise.all([
    prisma.goal.findMany({ where: { userId, status: "ACTIVE", parentId: null }, select: { id: true, title: true, areaId: true } }),
    prisma.project.findMany({ where: { userId, status: "ACTIVE" }, select: { id: true, title: true, areaId: true } }),
  ])
  const g = goals.filter((x) => plain(x.title) === n)
  const p = projects.filter((x) => plain(x.title) === n)
  if (g.length + p.length !== 1) return null
  return g[0] ? { kind: "GOAL" as const, ...g[0] } : { kind: "PROJECT" as const, ...p[0]! }
}

// "The bench is taken", "swap squats" (GY8): two things done before in the same part of life.
const TAKEN = /^(?:the\s+)?(.{2,40}?)\s+(?:machine\s+|station\s+|rack\s+)?(?:is\s+)?(?:taken|busy|occupied|not\s+free)[.!]?$|^swap\s+(?:out\s+)?(?:the\s+)?(.{2,40}?)[.!]?$/i

/** "Incline press 20 kg 3x10" → "incline press": the name before the numbers. */
export const thingName = (title: string) =>
  title.toLowerCase().replace(/^(?:did|done|log)\s+/, "").split(/\s\d|\s[x×]\d/)[0]!.replace(/[^\p{L}\s'-]/gu, "").trim()

/** Up to two others from the same part of life, newest first, with the last time's words. */
export const alternatives = (wanted: string, past: { title: string; topic: string }[]): { name: string; last: string }[] => {
  const w = thingName(wanted)
  const mine = past.find((p) => thingName(p.title).includes(w) || w.includes(thingName(p.title)))
  const topic = mine?.topic
  const seen = new Set<string>([w])
  const out: { name: string; last: string }[] = []
  for (const p of past) {
    if (topic && p.topic !== topic) continue
    const n = thingName(p.title)
    if (n.length < 3 || seen.has(n) || n.includes(w) || w.includes(n)) continue
    seen.add(n)
    out.push({ name: n.charAt(0).toUpperCase() + n.slice(1), last: p.title })
    if (out.length === 2) break
  }
  return topic ? out : []
}

export const workChat = async (userId: string, text: string) => {
  const t = text.trim()

  const tk = TAKEN.exec(t)
  if (tk) {
    const wanted = (tk[1] ?? tk[2] ?? "").trim()
    const past = await prisma.entry.findMany({
      where: { userId, kind: "HAPPENED", archivedAt: null, createdAt: { gte: new Date(Date.now() - 60 * 86_400_000) } },
      orderBy: { createdAt: "desc" },
      take: 300,
      select: { title: true, topic: true },
    })
    const alt = alternatives(wanted, past)
    if (alt.length) return said(`Two you've done before:\n${alt.map((a) => `• ${a.name} (last: ${a.last})`).join("\n")}`)
    if (past.some((p) => thingName(p.title).includes(thingName(wanted)))) return said("Nothing else from that part of life is logged yet. Any move you like counts; tell me what you did and it's kept.")
  }

  const f = FILE.exec(t)
  if (f && !/^https?$/i.test(f[1]!)) {
    const home = await named(userId, f[1]!)
    if (home) {
      const today = (await getUserNow(userId)).isoDate
      const w = parseWhen(f[2]!, today)
      const title = w.rest.replace(/[.!]+$/, "").trim()
      if (title.length >= 2) {
        const task = await prisma.task.create({
          data: {
            userId,
            title,
            areaId: home.areaId,
            ...(home.kind === "GOAL" ? { goalId: home.id } : { projectId: home.id }),
            ...(w.dueKey ? { dueDate: dateFromKey(w.dueKey), dueKind: w.dueKind ?? "BY" } : {}),
          },
        })
        const ev = await recordActivity(userId, { type: "CREATED", itemType: "TASK", itemId: task.id, title, source: "CHAT", undo: { kind: "ARCHIVE_TASK", taskId: task.id } })
        const when = w.dueKey ? ` · ${w.dueKind === "ON" ? "on" : "by"} ${new Date(`${w.dueKey}T00:00:00Z`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })}` : ""
        return said(`Filed under ${home.title}: ${title}${when}.`, [{ type: "RECORDED", id: task.id, title, topic: home.title, activityId: ev?.id ?? undefined }])
      }
    }
  }

  const p = PRIORITY.exec(t)
  const name = p ? (p[1] ?? p[2] ?? "").trim() : ""
  if (name) {
    // An area is the season chat's ("make X my focus"); only goals and projects here.
    const areas = await prisma.area.findMany({ where: { userId, isActive: true }, select: { name: true } })
    if (areas.some((a) => plain(a.name) === plain(name))) return null
    const home = await named(userId, name)
    if (!home) return null
    const tasks = await prisma.task.findMany({
      where: { userId, archivedAt: null, status: { in: ["TODO", "IN_PROGRESS"] }, ...(home.kind === "GOAL" ? { goalId: home.id } : { projectId: home.id }) },
      select: { id: true, priority: true },
    })
    const undo: UndoPayload[] = tasks.map((x) => ({ kind: "RESTORE_FIELDS" as const, model: "task" as const, id: x.id, prev: { priority: x.priority } }))
    if (tasks.length) await prisma.task.updateMany({ where: { userId, id: { in: tasks.map((x) => x.id) } }, data: { priority: "CRITICAL" } })
    if (home.kind === "GOAL") {
      const g = await prisma.goal.findFirst({ where: { id: home.id, userId }, select: { priority: true } })
      await prisma.goal.update({ where: { id: home.id }, data: { priority: "CRITICAL" } })
      undo.push({ kind: "RESTORE_FIELDS", model: "goal", id: home.id, prev: { priority: g?.priority ?? "MEDIUM" } })
    }
    const ev = await recordActivity(userId, { type: "UPDATED", itemType: home.kind === "GOAL" ? "PROJECT" : "PROJECT", itemId: home.id, title: `${home.title} first`, source: "CHAT", undo: { kind: "MANY", items: undo } })
    return said(
      tasks.length ? `${home.title} comes first now: its ${tasks.length === 1 ? "next step is" : `${tasks.length} open steps are`} offered before anything else.` : `${home.title} comes first now. Its next steps will be offered first.`,
      [{ type: "RECORDED", id: home.id, title: home.title, topic: OTHER_TOPIC, activityId: ev?.id ?? undefined }],
    )
  }
  return null
}
