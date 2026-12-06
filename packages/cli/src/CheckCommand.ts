import { InvalidDocumentIndex } from "@stato/core"
import { ContentError, compileSite, InvalidSchemaExamples } from "@stato/vite"
import { Array, Console, Effect, Path, Result } from "effect"
import { Command, Flag } from "effect/cli"
import { commandFailure } from "./CommandFailure.js"

const diagnosticsFor = (error: Effect.Error<ReturnType<typeof compileSite>>, root: string) => {
  if (error instanceof InvalidSchemaExamples) {
    return error.diagnostics
  }

  if (error instanceof InvalidDocumentIndex) {
    return Array.map(error.diagnostics, (issue) => {
      return { ...issue, code: `stato.${issue.kind}` }
    })
  }

  if (error instanceof ContentError) {
    const { code, detail, source, line } = error

    return [
      { code: code ?? "stato.content", source, detail, ...(line === undefined ? {} : { line }) },
    ]
  }

  return [{ code: "stato.content", source: root, detail: error.message }]
}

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
        yield* Console.log(
          JSON.stringify({ ok: false, diagnostics: diagnosticsFor(error, root) }, null, 2),
        )
      }

      return yield* commandFailure("check", path.resolve(root))(error)
    }),
  ).pipe(Command.withDescription("Validate the production site without writing dist/"))
}
