#!/usr/bin/env node
import * as NodeRuntime from "@effect/platform-node/NodeRuntime"
import * as NodeServices from "@effect/platform-node/NodeServices"
import { Effect, Layer } from "effect"
import { Command } from "effect/cli"
import { commandForPackage } from "./commands.js"
import { readInstalledPackage } from "./InstalledPackage.js"
import { ProjectInitializer } from "./ProjectInitializer.js"
import { SiteRunner } from "./SiteRunner.js"

const application = Layer.mergeAll(ProjectInitializer.layer, SiteRunner.layer).pipe(
  Layer.provideMerge(NodeServices.layer),
)

Effect.gen(function* () {
  const { name, version } = yield* readInstalledPackage()

  yield* Command.run(commandForPackage(name), { version })
}).pipe(Effect.provide(application), NodeRuntime.runMain)
