// Invented errands: nothing here knows anyone's life.
import { describe, expect, it } from "vitest"
import { errandPlace, errandsByPlace, worthACard } from "./errands.rules.js"

describe("errands by place (WE4)", () => {
  it("reads the place in the person's own words", () => {
    expect(errandPlace("Buy batteries at the market")).toBe("Market")
    expect(errandPlace("Pick up medicines from the pharmacy")).toBe("Pharmacy")
    expect(errandPlace("Return the book to the library.")).toBe("Library")
    expect(errandPlace("Get rice at D-Mart")).toBe("D-Mart")
    expect(errandPlace("Pay the electricity bill at the post office")).toBe("Post office")
  })

  it("leaves things that are not errands, or have no place", () => {
    expect(errandPlace("Bench press at the gym")).toBeNull()
    expect(errandPlace("Buy a gift")).toBeNull()
    expect(errandPlace("Call the bank")).toBeNull()
    expect(errandPlace("Print the report at work")).toBeNull()
  })

  it("groups by place, the fullest first", () => {
    const g = errandsByPlace([
      { id: "1", title: "Buy batteries at the market" },
      { id: "2", title: "Return the book to the library" },
      { id: "3", title: "Get onions at the market" },
      { id: "4", title: "Call the bank" },
    ])
    expect(g.map((x) => [x.place, x.items.map((i) => i.id)])).toEqual([
      ["Market", ["1", "3"]],
      ["Library", ["2"]],
    ])
    expect(worthACard(g)).toBe(true)
    expect(worthACard(errandsByPlace([{ id: "2", title: "Return the book to the library" }]))).toBe(false)
  })
})
