import { fileURLToPath } from "node:url"
import { Array, Effect, FileSystem, Path, Schema } from "effect"
import { archiveName, readBundle } from "../src/LocalPackageBundle.js"
import { runProcess } from "./ConsumerProcess.js"

const JsonObject = Schema.fromJsonString(Schema.Record(Schema.String, Schema.Unknown))

/** Install from the copied artifact using the same command that the generated README gives. */
export const installReferences = Effect.fn("test.installReferences")(function* (
  root: string,
  sourceDirectory?: string,
) {
  const fileSystem = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const directory = sourceDirectory ?? path.join(root, ".stato/packages")
  const bundle = yield* readBundle(directory)

  if (sourceDirectory !== undefined) {
    yield* fileSystem.copyFile(
      path.join(directory, archiveName("docgen", bundle)),
      path.join(root, ".stato/packages", archiveName("docgen", bundle)),
    )
  }
  const readme = yield* fileSystem.readFileString(path.join(sourceDirectory ?? root, "README.md"))
  const command = readme.match(/^pnpm add -D (file:[^\s]+) (effect@[^\s]+)$/m)
  const parameters = yield* Schema.decodeUnknownEffect(
    Schema.Struct({ archive: Schema.String, effect: Schema.String }),
  )({
    archive: command?.[1],
    effect: command?.[2],
  })
  const modules = yield* fileSystem.readFileString(path.join(root, "node_modules/.modules.yaml"))
  const store = yield* Schema.decodeUnknownEffect(Schema.NonEmptyString)(
    modules.match(/^storeDir: (.+)$/m)?.[1],
  )

  return yield* runProcess(root, "pnpm", [
    "add",
    "-D",
    parameters.archive,
    parameters.effect,
    "--prefer-offline",
    "--store-dir",
    store,
    "--ignore-scripts",
  ])
})

/** Exercise the public Schema guide against the equivalent imports in the private bundle. */
export const writeSchemaGuide = Effect.fn("test.writeSchemaGuide")(function* (root: string) {
  const fileSystem = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const guide = yield* fileSystem.readFileString(
    fileURLToPath(
      new URL("../../../apps/docs/content/guides/schema-references.md", import.meta.url),
    ),
  )
  const blocks = Array.map(
    Array.fromIterable(guide.matchAll(/^```ts\n([\s\S]*?)^```/gm)),
    (match) => {
      return match[1]
    },
  )
  const snippets = yield* Schema.decodeUnknownEffect(
    Schema.Struct({
      definition: Schema.String,
      selection: Schema.String,
      configuration: Schema.String,
    }),
  )({
    definition: blocks[0],
    selection: blocks[1],
    configuration: blocks[2],
  })

  yield* fileSystem.makeDirectory(path.join(root, "definitions"))
  yield* fileSystem.writeFileString(path.join(root, "definitions/person.ts"), snippets.definition)
  yield* fileSystem.writeFileString(
    path.join(root, "references.ts"),
    snippets.selection.replace('"stato-docs/references"', '"@stato/docgen/references"'),
  )
  yield* fileSystem.writeFileString(
    path.join(root, "stato.config.ts"),
    snippets.configuration.replace('"stato-docs"', '"@stato/core"'),
  )
  yield* fileSystem.writeFileString(
    path.join(root, "content/index.md"),
    '---\ntitle: People guide\n---\n## Create a person\n\n[Person](@ref/schema:Person)\n\n::Schema{ref="schema:Person"}\n',
  )
  const tsconfig = yield* fileSystem
    .readFileString(path.join(root, "tsconfig.json"))
    .pipe(Effect.flatMap(Schema.decodeUnknownEffect(JsonObject)))

  yield* fileSystem.writeFileString(
    path.join(root, "tsconfig.json"),
    JSON.stringify({
      ...tsconfig,
      include: ["stato.config.ts", "references.ts", "definitions/**/*.ts"],
    }),
  )
})

export const contractsSource = `import { Schema } from "effect"
import { HttpApi, HttpApiEndpoint, HttpApiGroup } from "effect/http-api"
import { Rpc, RpcGroup } from "effect/rpc"
import { Person } from "./person.js"

export const PeopleApi = HttpApi.make("people").add(
  HttpApiGroup.make("people").add(HttpApiEndpoint.get("list", "/people", { success: Schema.Array(Person) })),
)
export const PeopleRpc = RpcGroup.make(Rpc.make("FindPerson", { payload: { name: Schema.String }, success: Person }))
`

export const selectionSource = (route = "/reference/person/") => {
  return `import type { References } from "@stato/docgen/references"
import { Person } from "./definitions/person.js"
import { PeopleApi, PeopleRpc } from "./definitions/contracts.js"

export default {
  schemas: [{name:"Person",title:"Person",route:${JSON.stringify(route)},schema:Person}],
  apis: [{name:"People",title:"People API",route:"/reference/people-api/",api:PeopleApi}],
  rpcs: [{name:"People",title:"People RPC",route:"/reference/people-rpc/",group:PeopleRpc,version:"1.0.0"}],
} satisfies References
`
}

export const configuredSite = `import type { StatoConfig } from "@stato/core"
export default {
  site:{title:"People documentation"},base:"/manual/",references:"references.ts",enhanceContent:false,
  navigation:[{title:"Start here",pages:["/","@ref/schema:Person","@ref/http-api:People","@ref/rpc:People"]}],
} satisfies StatoConfig
`
