import * as NodeRuntime from "@effect/platform-node/NodeRuntime"
import * as NodeServices from "@effect/platform-node/NodeServices"
import { Console, Effect, Schema, SemVer } from "effect"
import { Argument, Command } from "effect/cli"
import { packageRelease } from "./PackageRelease.js"

Command.make(
  "package-release",
  {
    directory: Argument.String("directory").pipe(Argument.withSchema(Schema.NonEmptyString)),
    version: Argument.String("version").pipe(Argument.withSchema(Schema.SemVerFromString)),
  },
  Effect.fn(function* ({ directory, version }) {
    const artifact = yield* packageRelease(directory, SemVer.format(version))

    yield* Console.log(`Packed ${artifact}`)
  }),
).pipe(
  Command.withDescription("Pack a registry-ready Stato archive"),
  Command.run({ version: "0.0.0" }),
  Effect.scoped,
  Effect.provide(NodeServices.layer),
  NodeRuntime.runMain,
)
