#!/usr/bin/env node
import * as NodeRuntime from "@effect/platform-node/NodeRuntime"
import * as NodeServices from "@effect/platform-node/NodeServices"
import { Effect, Layer } from "effect"
import { Command } from "effect/cli"
import { command } from "./commands.js"
import { ProjectInitializer } from "./ProjectInitializer.js"
import { SiteRunner } from "./SiteRunner.js"

const application = Layer.mergeAll(ProjectInitializer.layer, SiteRunner.layer).pipe(
  Layer.provideMerge(NodeServices.layer),
)

command.pipe(Command.run({ version: "0.0.0" }), Effect.provide(application), NodeRuntime.runMain)
