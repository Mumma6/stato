import { Effect, Layer, Schema } from "effect"
import { contentBrowserLayer } from "./ContentBrowser.js"
import { HttpApiExplorerDefinitions } from "./HttpApiExplorerDefinition.js"
import { SchemaExplorerDefinitions } from "./SchemaFormDefinition.js"

/** Browser application boundary; bare imports share Vite's optimized Effect runtime. */
export const launchContentBrowser = (
  definitions: unknown = {},
  httpApiDefinitions: unknown = {},
) => {
  Effect.gen(function* () {
    const explorers = yield* Schema.decodeUnknownEffect(SchemaExplorerDefinitions)(definitions)
    const httpApiExplorers = yield* Schema.decodeUnknownEffect(HttpApiExplorerDefinitions)(
      httpApiDefinitions,
    )
    yield* Layer.launch(contentBrowserLayer(document, explorers, httpApiExplorers))
  }).pipe(Effect.runFork)
}
