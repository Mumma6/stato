import { InvalidDocumentIndex } from "@stato/core"
import { ContentError, compileSite } from "@stato/vite"
import { Array, Console, Effect, Path, Result } from "effect"
import { Command, Flag } from "effect/cli"
import { commandFailure } from "./CommandFailure.js"

export const makeCheckCommand = (root: Flag.Flag<string>) => {
  return Command.make(
    "check",
    { root, json: Flag.Boolean("json").pipe(Flag.withDefault(false)) },
    Effect.fn(function* ({ root, json }) {
      const path = yield* Path.Path
      const result = yield* Effect.result(compileSite(path.resolve(root)))

      if (Result.isSuccess(result)) {
        const pages = result.success.index.documents.length
        yield* Console.log(
          json
            ? JSON.stringify({ ok: true, pages, diagnostics: [] })
            : `Checked ${pages} published pages.`,
        )

        return
      }

      const error = result.failure

      if (json) {
        const diagnostics =
          error instanceof InvalidDocumentIndex
            ? Array.map(error.diagnostics, (issue) => {
                return { ...issue, code: `stato.${issue.kind}` }
              })
            : [
                {
                  code:
                    error instanceof ContentError
                      ? (error.code ?? "stato.content")
                      : "stato.content",
                  source: error instanceof ContentError ? error.source : root,
                  detail: error instanceof ContentError ? error.detail : error.message,
                  ...(error instanceof ContentError && error.line !== undefined
                    ? { line: error.line }
                    : {}),
                },
              ]

        yield* Console.log(JSON.stringify({ ok: false, diagnostics }, null, 2))
      }

      return yield* commandFailure("check", path.resolve(root))(error)
    }),
  ).pipe(Command.withDescription("Validate the production site without writing dist/"))
}
