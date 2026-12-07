import { SearchArtifactError, SearchArtifactReader } from "@stato/search"
import { Effect } from "effect"

export const browserSearchReader = SearchArtifactReader.layer((source) => {
  return Effect.tryPromise({
    try: async (signal): Promise<unknown> => {
      const response = await fetch(source, { signal, mode: "same-origin" })

      if (!response.ok) {
        throw new SearchArtifactError({ source })
      }

      return response.json()
    },
    catch: () => {
      return new SearchArtifactError({ source })
    },
  }).pipe(
    Effect.timeoutOrElse({
      duration: "10 seconds",
      orElse: () => {
        return Effect.fail(new SearchArtifactError({ source }))
      },
    }),
  )
})
