import {
  compareUrlInventories,
  inventoryFilename,
  migrationPreviewFor,
  PreviewOrigin,
  UrlBaseline,
  UrlExceptions,
  UrlInventory,
} from "@stato/core"
import { Array, Console, Effect, FileSystem, Option, Path, Schema } from "effect"
import { Argument, Command, Flag } from "effect/cli"
import { CommandFailure, commandFailure } from "./CommandFailure.js"

const readInput = Effect.fnUntraced(function* <Value>(
  schema: Schema.Decoder<Value>,
  source: string,
) {
  const fileSystem = yield* FileSystem.FileSystem
  const fail = commandFailure("read URL inventory", source)
  const input = yield* fileSystem.readFileString(source).pipe(Effect.mapError(fail))

  return yield* Schema.decodeUnknownEffect(Schema.fromJsonString(schema))(input).pipe(
    Effect.mapError(fail),
  )
})

export const urlCheck = Command.make(
  "check-urls",
  {
    baseline: Argument.String("baseline"),
    current: Flag.String("current").pipe(Flag.optional),
    exceptions: Flag.String("exceptions").pipe(Flag.optional),
    previewReport: Flag.Boolean("preview-report").pipe(
      Flag.withDescription(
        "List preserved routes, aliases, and fragments with preview destinations",
      ),
      Flag.withDefault(false),
    ),
    previewOrigin: Flag.String("preview-origin").pipe(
      Flag.withDescription("HTTP(S) origin for preview links, without the deployment base"),
      Flag.optional,
    ),
    json: Flag.Boolean("json").pipe(Flag.withDefault(false)),
  },
  Effect.fn(function* ({ baseline, current, exceptions, json, previewReport, previewOrigin }) {
    const path = yield* Path.Path
    const currentFile = Option.getOrElse(current, () => {
      return path.join("dist", inventoryFilename)
    })
    const [previous, inventory, accepted] = yield* Effect.all([
      readInput(UrlBaseline, baseline),
      readInput(UrlInventory, currentFile),
      Option.match(exceptions, {
        onNone: () => {
          return Effect.succeed({})
        },
        onSome: (file) => {
          return readInput(UrlExceptions, file)
        },
      }),
    ])
    const findings = compareUrlInventories(previous, inventory, accepted)
    const failures = Array.filter(findings, (finding) => {
      return finding.exception === undefined
    })

    const origin = yield* Effect.forEach(Option.toArray(previewOrigin), (value) => {
      return Schema.decodeUnknownEffect(PreviewOrigin)(value).pipe(
        Effect.map((validated) => {
          return new URL(validated).origin
        }),
        Effect.mapError(commandFailure("read preview origin", "--preview-origin")),
      )
    })
    const review =
      previewReport || Option.isSome(previewOrigin)
        ? migrationPreviewFor(previous, inventory, accepted, origin[0], findings)
        : undefined

    if (json) {
      yield* Console.log(
        JSON.stringify(
          {
            ok: failures.length === 0,
            findings,
            ...(review === undefined ? {} : { previewReport: review }),
          },
          null,
          2,
        ),
      )
    } else if (findings.length === 0) {
      yield* Console.log("All baseline URLs remain available.")
    } else {
      yield* Effect.forEach(
        findings,
        ({ code, address, suggestion, exception, kind }) => {
          return Console.log(
            `${code}${kind ? ` (${kind})` : ""} ${address}${suggestion ? ` → ${suggestion}` : ""}${exception ? ` (accepted: ${exception})` : ""}`,
          )
        },
        { discard: true },
      )
    }

    if (!json && review !== undefined) {
      yield* Effect.forEach(
        review.routes,
        (route) => {
          return Effect.gen(function* () {
            yield* Console.log(
              `${route.delivery} ${route.preview}${route.canonical && route.canonical !== route.preview ? ` → ${route.canonical}` : ""}`,
            )
            yield* Effect.forEach(
              route.fragments,
              (fragment) => {
                return Console.log(
                  `  ${fragment.status} ${fragment.preview}${fragment.suggestedPreview ? ` → ${fragment.suggestedPreview}` : ""}`,
                )
              },
              { discard: true },
            )
          })
        },
        { discard: true },
      )
      yield* Effect.forEach(
        review.aliases,
        (alias) => {
          return Console.log(`static-copy ${alias.preview} → ${alias.canonical}`)
        },
        { discard: true },
      )
      yield* Console.log("Verify HTTP status, redirects, and Markdown MIME on the preview host.")
    }

    if (failures.length > 0) {
      return yield* new CommandFailure({
        operation: "check URLs",
        source: baseline,
        detail: `${failures.length} published addresses are missing from ${currentFile}.`,
      })
    }
  }),
).pipe(Command.withDescription("Check published routes and anchors against an earlier inventory"))
