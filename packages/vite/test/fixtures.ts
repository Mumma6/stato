import { NodeFileSystem } from "@effect/platform-node"
import { Effect, FileSystem } from "effect"
import { Window } from "happy-dom"

export const testLayer = NodeFileSystem.layer

export const fixture = Effect.fn("test.fixture")(function* (prefix: string) {
  const fileSystem = yield* FileSystem.FileSystem

  const temporary = yield* fileSystem.makeTempDirectoryScoped({ prefix })

  const root = yield* fileSystem.realPath(temporary)

  return { root, fileSystem }
})

export const windowFor = (html: string) => {
  return Effect.acquireRelease(
    Effect.sync(() => {
      const window = new Window({ settings: { enableJavaScriptEvaluation: false } })

      window.document.write(html)

      return window
    }),
    (window) => {
      return Effect.promise(() => {
        return window.happyDOM.close()
      })
    },
  )
}
