// How well does the real AI read what people give? Five invented people, no database.
// Run with the database address blanked, so AI usage isn't logged to the live one:
//   DATABASE_URL=postgresql://none:none@127.0.0.1:1/none npx tsx src/scripts/try-understand.ts

import "../config/env.config.js"
import { understand } from "../modules/entry/entry.ai.js"
import { PEOPLE } from "./try-understand.people.js"

if (!process.env.DATABASE_URL?.includes("127.0.0.1:1/")) {
  console.error("Blank DATABASE_URL first (see the top of this file).")
  process.exit(1)
}

for (const [who, text] of Object.entries(PEOPLE)) {
  const got = await understand(text, "2026-11-27", "Friday")
  console.log(`\n=== ${who} ${got.byCode ? "(without AI)" : ""}\n${text}\n---`)
  for (const i of got.items) {
    const when = [i.days.join(","), i.time, i.date].filter(Boolean).join(" ")
    const numbers = i.numbers.map((n) => `${n.label ?? ""} ${n.value}${n.unit ?? ""}`.trim()).join("; ")
    console.log(`${i.kind.padEnd(8)} [${i.topic}] ${i.title}${i.detail ? ` — ${i.detail}` : ""}${when ? ` {${when}}` : ""}${numbers ? ` <${numbers}>` : ""}`)
  }
}
process.exit(0)
