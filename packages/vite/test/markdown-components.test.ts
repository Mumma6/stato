import { assert, it } from "@effect/vitest"
import { defineMarkdownComponent } from "@stato/ui/components"
import { Effect, Schema } from "effect"
import { parsePage } from "../src/content.js"

const components = {
  Loan: defineMarkdownComponent(
    Schema.Struct({ days: Schema.NumberFromString.check(Schema.isFinite()) }),
    ({ days }) => {
      return `## Due date\n\nReturn after ${days + 1} days. [More](./terms.md).`
    },
  ),
}

const pageWith = (body: string) => {
  return `---\ntitle: Loans\n---\n\n${body}`
}

it.effect("indexes each expanded occurrence, including headings and links inside a callout", () => {
  return Effect.gen(function* () {
    const page = yield* parsePage(
      "loans.md",
      pageWith('::Loan{days="6"}\n\n:::Callout\n::Loan{days="20"}\n:::'),
      components,
    )
    assert.deepEqual(
      page.document.headings.map((heading) => {
        return heading.id
      }),
      ["due-date", "due-date-2"],
    )
    assert.include(page.document.text, "Return after 7 days.")
    assert.include(page.document.text, "Return after 21 days.")
    assert.lengthOf(page.document.links, 2)
  })
})

it.effect(
  "reports the calling page for invalid attributes, discarded content and recursive output",
  () => {
    return Effect.gen(function* () {
      for (const [body, problem] of [
        ['::Loan{days="later"}', "Invalid attributes"],
        ['::Loan{days="4" extra="yes"}', "Unknown attribute"],
        [':::Loan{days="4"}\nLost text\n:::', "standalone directive"],
      ] as const) {
        const error = yield* Effect.flip(parsePage("loans.md", pageWith(body), components))
        assert.include(error.message, "loans.md")
        assert.include(error.message, problem)
      }

      const error = yield* Effect.flip(
        parsePage("loans.md", pageWith("::Again"), {
          Again: defineMarkdownComponent(Schema.Struct({}), () => {
            return "::Again"
          }),
        }),
      )
      assert.include(error.message, "Cannot expand Again")
    })
  },
)
