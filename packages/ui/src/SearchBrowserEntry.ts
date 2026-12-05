import { Effect, Layer, Schema } from "effect"
import { BrowserRouter, HtmlHydrate } from "effect/ui/html"
import { SearchPage } from "./SearchPage.js"
import { SearchRoute } from "./SearchRoute.js"

/** Hydrate only the dedicated search root, using the official state and props codecs. */
const main = Effect.gen(function* () {
  const root = document.getElementById("stato-search")
  const stateElement = document.getElementById("stato-search-state")

  if (root === null || stateElement === null) {
    return
  }

  const state = yield* Schema.decodeUnknownEffect(
    Schema.fromJsonString(Schema.Record(Schema.String, Schema.Unknown)),
  )(stateElement.textContent)

  const props = yield* HtmlHydrate.decodeProps(SearchPage, state)

  yield* Layer.launch(
    HtmlHydrate.hydrate(SearchPage, props, root, state).pipe(
      Layer.provide(BrowserRouter.layer({ routes: SearchRoute, base: props.base })),
    ),
  )
})

export const launchSearch = () => {
  return Effect.runFork(main)
}
