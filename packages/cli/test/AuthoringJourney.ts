import { assert } from "@effect/vitest"
import { Effect, FileSystem, Path } from "effect"
import { readPage, readResponse, runProcess } from "./ConsumerProcess.js"

const introduction = (installation?: string) => {
  return `---
title: Small manual
---
## Welcome

${installation === undefined ? "Installation guide removed." : `[Installation](${installation})`}
[Try the guide](./guide/start.md#try-it)
![Example diagram](/images/diagram.svg)
[Download the example](/downloads/example.txt)
`
}

const guide = (installation?: string, draft = false) => {
  return `---
title: First steps
draft: ${draft}
---
## Try it

Read one useful explanation.
${installation === undefined ? "The old installation page is no longer needed." : `[Installation](${installation})`}
`
}

const configuration = {
  site: { title: "Small manual" },
  base: "/manual/",
  search: true,
  enhanceContent: false,
}

export const prepareAuthoring = Effect.fn("test.prepareAuthoring")(function* (root: string) {
  const fileSystem = yield* FileSystem.FileSystem
  const path = yield* Path.Path

  yield* fileSystem.makeDirectory(path.join(root, "content/guide"), { recursive: true })
  yield* fileSystem.makeDirectory(path.join(root, "public/images"), { recursive: true })
  yield* fileSystem.makeDirectory(path.join(root, "public/downloads"), { recursive: true })
  yield* fileSystem.writeFileString(
    path.join(root, "stato.config.ts"),
    `export default ${JSON.stringify(configuration)}`,
  )
  yield* fileSystem.writeFileString(
    path.join(root, "content/index.md"),
    introduction("./install.md"),
  )
  yield* fileSystem.writeFileString(
    path.join(root, "content/guide/start.md"),
    guide("../install.md"),
  )
  yield* fileSystem.writeFileString(
    path.join(root, "content/install.md"),
    "---\ntitle: Installation\n---\n## Install\n\n```sh\npnpm add my-library\n```\n",
  )
  yield* fileSystem.writeFileString(
    path.join(root, "content/draft.md"),
    "---\ntitle: Upcoming feature\ndraft: true\n---\nNot ready for publication.\n",
  )
  yield* fileSystem.writeFileString(
    path.join(root, "public/images/diagram.svg"),
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 40"><rect width="100" height="40" /></svg>',
  )
  yield* fileSystem.writeFileString(
    path.join(root, "public/downloads/example.txt"),
    "Example download",
  )
})

/** A normal author edits files; no Effect definitions or reference modules are involved. */
export const authoringJourney = Effect.fn("test.authoringJourney")(function* (
  root: string,
  url: string,
) {
  const fileSystem = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const home = path.join(root, "content/index.md")
  const nested = path.join(root, "content/guide/start.md")
  const config = path.join(root, "stato.config.ts")
  const valid = (expected: string) => {
    return readPage(url, expected, "new ErrorOverlay")
  }

  const initial = yield* valid('href="/manual/install/"')

  assert.include(initial, "/manual/images/diagram.svg")
  assert.include(initial, 'href="/manual/guide/start/#try-it"')
  yield* readPage(`${url}downloads/example.txt`, "Example download")
  yield* readPage(`${url}images/diagram.svg`, "<svg")
  yield* readPage(`${url}draft/`, "Draft · Development preview")

  yield* fileSystem.writeFileString(
    nested,
    "---\ndescription: Missing title\n---\nBroken metadata\n",
  )
  const metadataFailure = yield* readPage(url, "start.md")

  assert.include(metadataFailure, "title")
  assert.include(metadataFailure, "Small manual")
  yield* fileSystem.writeFileString(nested, guide("../install.md"))
  yield* valid('href="/manual/guide/start/#try-it"')

  yield* fileSystem.writeFileString(
    home,
    introduction("./install.md").replace("#try-it", "#missing-section"),
  )
  const anchorFailure = yield* readPage(url, "missing-section")

  assert.include(anchorFailure, "index.md")
  yield* fileSystem.writeFileString(home, introduction("./install.md"))
  yield* valid('href="/manual/guide/start/#try-it"')

  yield* fileSystem.rename(
    path.join(root, "content/install.md"),
    path.join(root, "content/setup.md"),
  )
  yield* readPage(url, "new ErrorOverlay")
  yield* fileSystem.writeFileString(home, introduction("./setup.md"))
  yield* fileSystem.writeFileString(nested, guide("../setup.md"))
  const renamed = yield* valid('href="/manual/setup/"')

  assert.notInclude(renamed, 'href="/manual/install/"')
  const oldAddress = yield* readResponse(`${url}install/`)

  assert.strictEqual(oldAddress.status, 404)
  yield* runProcess(root, "pnpm", ["build"])
  assert.isTrue(yield* fileSystem.exists(path.join(root, "dist/setup/index.html")))
  yield* fileSystem.remove(path.join(root, "content/setup.md"))
  yield* readPage(url, "new ErrorOverlay")
  yield* fileSystem.writeFileString(home, introduction())
  yield* fileSystem.writeFileString(nested, guide())
  const removed = yield* valid("Installation guide removed.")

  assert.notInclude(removed, 'href="/manual/setup/"')
  const removedAddress = yield* readResponse(`${url}setup/`)

  assert.strictEqual(removedAddress.status, 404)
  yield* fileSystem.remove(path.join(root, "public/downloads/example.txt"))
  const assetFailure = yield* readPage(url, "new ErrorOverlay")

  assert.include(assetFailure, "/downloads/example.txt")
  yield* fileSystem.writeFileString(
    path.join(root, "public/downloads/example.txt"),
    "Restored example download",
  )
  yield* valid("Installation guide removed.")
  yield* readPage(`${url}downloads/example.txt`, "Restored example download")

  const organized = {
    ...configuration,
    navigation: [{ title: "Start here", pages: ["/", "/guide/start/"] }],
  }

  yield* fileSystem.writeFileString(config, `export default ${JSON.stringify(organized)}`)
  yield* valid("Start here")
  yield* fileSystem.writeFileString(
    config,
    `export default ${JSON.stringify({ ...organized, navigaton: [] })}`,
  )
  const configurationFailure = yield* readPage(url, "navigaton")

  assert.include(configurationFailure, "stato.config.ts")
  yield* fileSystem.writeFileString(config, `export default ${JSON.stringify(organized)}`)
  yield* valid("Start here")

  yield* fileSystem.writeFileString(nested, guide(undefined, true))
  yield* readPage(`${url}guide/start/`, "Draft · Development preview")
  const failedBuild = yield* runProcess(root, "pnpm", ["build"], 1)

  assert.include(failedBuild, "/guide/start/")
  assert.notInclude(failedBuild, "~effect/Effect")
  yield* fileSystem.writeFileString(nested, guide())
  yield* valid("Start here")
  const publishedPreview = yield* readPage(
    `${url}guide/start/`,
    "Read one useful explanation.",
    "Draft · Development preview",
  )

  assert.notInclude(publishedPreview, "new ErrorOverlay")
})

export const verifyAuthoredBuild = Effect.fn("test.verifyAuthoredBuild")(function* (root: string) {
  const fileSystem = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const home = yield* fileSystem.readFileString(path.join(root, "dist/index.html"))
  const search = yield* fileSystem.readFileString(path.join(root, "dist/search/index.html"))

  assert.include(home, "Start here")
  assert.include(home, 'href="/manual/guide/start/#try-it"')
  assert.notInclude(home, "Upcoming feature")
  assert.notInclude(search, "Upcoming feature")
  assert.isFalse(yield* fileSystem.exists(path.join(root, "dist/draft/index.html")))
  assert.isFalse(yield* fileSystem.exists(path.join(root, "dist/setup/index.html")))
  assert.isTrue(yield* fileSystem.exists(path.join(root, "dist/images/diagram.svg")))
  assert.strictEqual(
    yield* fileSystem.readFileString(path.join(root, "dist/downloads/example.txt")),
    "Restored example download",
  )
})
