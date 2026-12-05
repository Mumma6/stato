import * as Cloudflare from "@alchemy.run/cloudflare"
import * as Alchemy from "alchemy"
import { Effect } from "effect"

export default Alchemy.Stack(
  "StatoDocs",
  { providers: Cloudflare.providers(), state: Alchemy.localState() },
  Effect.gen(function* () {
    const site = yield* Cloudflare.Worker("Website", {
      name: "stato-docs",
      assets: {
        directory: "../../apps/docs/dist",
        htmlHandling: "force-trailing-slash",
        notFoundHandling: "404-page",
      },
      compatibility: { date: "2026-12-05" },
      workersDev: { enabled: true, previewsEnabled: false },
    })

    return { url: site.url }
  }),
)
