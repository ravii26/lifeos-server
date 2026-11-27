// Reading a file, with the AI replaced.
import { beforeEach, describe, expect, it, vi } from "vitest"

const generate = vi.hoisted(() => vi.fn())
vi.mock("../../lib/gemini.js", () => ({ geminiClient: { getGenerativeModel: () => ({ generateContent: generate }) }, GEMINI_MODEL: "m" }))
vi.mock("../../lib/ai-usage.js", () => ({ withAiFeature: (_: string, fn: () => unknown) => fn() }))

const { readFileText, readable, MAX_FILE_BYTES } = await import("./entry.file.js")

const says = (text: string) => generate.mockResolvedValue({ response: { text: () => text } })
const file = Buffer.from("x")

beforeEach(() => vi.clearAllMocks())

describe("reading a PDF or a photo", () => {
  it("takes only those", () => {
    expect(["application/pdf", "image/jpeg", "image/png", "image/webp"].every(readable)).toBe(true)
    expect(["audio/mpeg", "video/mp4", "text/html", "image/svg+xml"].some(readable)).toBe(false)
  })

  it("returns the words, cut at what one go can hold", async () => {
    says("Timetable\nThursday: sports day")
    expect(await readFileText(file, "image/jpeg")).toEqual({ text: "Timetable\nThursday: sports day", cut: false })
    says("a".repeat(30000))
    const long = await readFileText(file, "application/pdf")
    expect([long.text.length, long.cut]).toEqual([24000, true])
  })

  it("says plainly when it can't", async () => {
    await expect(readFileText(file, "audio/mpeg")).rejects.toThrow("PDF or a photo")
    await expect(readFileText(Buffer.alloc(MAX_FILE_BYTES + 1), "image/png")).rejects.toThrow("too large")
    says("NONE")
    await expect(readFileText(file, "image/png")).rejects.toThrow("couldn't find any text")
    generate.mockRejectedValue(new Error("down"))
    await expect(readFileText(file, "image/png")).rejects.toThrow("couldn't read that file")
    expect(generate).toHaveBeenCalledTimes(2)
  })
})
