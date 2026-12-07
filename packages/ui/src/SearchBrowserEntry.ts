import { Effect, Schema } from "effect"
import { BrowserRouter, HtmlHydrate } from "effect/ui/html"
import { SearchPage } from "./SearchPage.js"
import { SearchRoute } from "./SearchRoute.js"
import { enableSearchReturn, searchReturnAddress } from "./SearchShortcut.js"

/** Hydrate only the dedicated search root, using the official state and props codecs. */
const main = Effect.scoped(
  Effect.gen(function* () {
    const root = document.getElementById("stato-search")
    const stateElement = document.getElementById("stato-search-state")

    if (root === null || stateElement === null) {
      return
    }

    const state = yield* Schema.decodeUnknownEffect(
      Schema.fromJsonString(Schema.Record(Schema.String, Schema.Unknown)),
    )(stateElement.textContent)

    const props = yield* HtmlHydrate.decodeProps(SearchPage, state)

    const returnAddress = searchReturnAddress(new URL(window.location.href), props.base)
    return yield* Effect.gen(function* () {
      const mounted = yield* HtmlHydrate.hydrateEffect(SearchPage, props, root, state)

      yield* mounted.adopted

      if (returnAddress !== undefined) {
        yield* Effect.acquireRelease(
          Effect.sync(() => {
            return enableSearchReturn(document, returnAddress)
          }),
          (release) => {
            return Effect.sync(release)
          },
        )
      }

      return yield* Effect.never
    }).pipe(Effect.provide(BrowserRouter.layer({ routes: SearchRoute, base: props.base })))
  }),
)

export const launchSearch = () => {
  return Effect.runFork(main)
}
