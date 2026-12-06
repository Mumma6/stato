import {
  compareUrlInventories,
  inventoryFilename,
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
    json: Flag.Boolean("json").pipe(Flag.withDefault(false)),
  },
  Effect.fn(function* ({ baseline, current, exceptions, json }) {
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

    if (json) {
      yield* Console.log(JSON.stringify({ ok: failures.length === 0, findings }, null, 2))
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

    if (failures.length > 0) {
      return yield* new CommandFailure({
        operation: "check URLs",
        source: baseline,
        detail: `${failures.length} published addresses are missing from ${currentFile}.`,
      })
    }
  }),
).pipe(Command.withDescription("Check published routes and anchors against an earlier inventory"))
