import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { CliError } from "effect/cli"
import { commandFailure } from "../src/CommandFailure.js"

it.effect(
  "renders expected bundler failures through native CLI messages and preserves their cause",
  () => {
    return Effect.sync(() => {
      const cause = new AggregateError(
        [
          { _tag: "ContentError", plugin: "stato", message: "guide.md: title is required" },
          {
            _tag: "InvalidDocumentIndex",
            plugin: "stato",
            message: "other.md: link /missing/ does not exist",
          },
        ],
        "Bundler stack presentation",
      )
      const failure = commandFailure("build", "/documentation")(cause)

      expect(failure.detail).toBe(
        "guide.md: title is required\nother.md: link /missing/ does not exist",
      )
      expect(CliError.getUserMessage(failure)).toBe(failure.message)
      expect(failure.cause).toBe(cause)
      expect(failure.operation).toBe("build")
      expect(failure.source).toBe("/documentation")
    })
  },
)

it.effect("retains unfamiliar failures instead of guessing at their formatting", () => {
  return Effect.sync(() => {
    const cause = new AggregateError(
      [{ _tag: "ContentError", plugin: "another-plugin", message: "Do not replace this context" }],
      "Original compiler diagnostic with context",
    )
    const failure = commandFailure("build", "/documentation")(cause)

    expect(failure.detail).toBe(cause.message)
    expect(failure.cause).toBe(cause)
    expect(commandFailure("init", "/documentation")("Already exists").detail).toBe("Already exists")
  })
})
