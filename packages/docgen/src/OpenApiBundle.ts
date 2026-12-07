import { createHash } from "node:crypto"
import { Array, Record, Schema } from "effect"

const jsonObject = Schema.is(Schema.JsonObject)
const jsonArray = Schema.is(Schema.Array(Schema.Json))
const escape = (key: string) => {
  return key.replaceAll("~", "~0").replaceAll("/", "~1")
}
const parseObject = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.JsonObject))
const inline = ["example", "examples", "default", "enum", "const"]
const dictionaries = ["properties", "patternProperties", "dependentSchemas", "$defs"]

type Location = { readonly file: string; readonly pointer: string }
type Entry = { readonly location: Location; readonly source: Schema.Json; readonly name: string }
type Rewrite = {
  readonly value: Schema.Json
  readonly entries: ReadonlyArray<Entry>
}

const resolveFile = (file: string, relative: string) => {
  if (relative === "") {
    return file
  }

  if (!/^(?:[A-Za-z0-9_.-]+\/)*[A-Za-z0-9_-][A-Za-z0-9._-]*\.json$/u.test(relative)) {
    throw new Error("Use a relative local JSON file.")
  }

  return Array.reduce(relative.split("/"), file.split("/").slice(0, -1), (segments, part) => {
    if (part === "..") {
      if (segments.length === 0) {
        throw new Error("Reference escapes the project.")
      }

      return segments.slice(0, -1)
    }

    return part === "." ? segments : [...segments, part]
  }).join("/")
}

const select = (value: Schema.Json, pointer: string) => {
  if (pointer === "") {
    return value
  }

  if (!pointer.startsWith("/") || /~(?![01])/u.test(pointer)) {
    throw new Error("Use a JSON Pointer fragment.")
  }

  return Array.reduce(pointer.slice(1).split("/"), value, (current, token) => {
    if (jsonObject(current) && Object.hasOwn(current, "$id")) {
      throw new Error("Schema base changes with $id are unsupported.")
    }

    const key = token.replaceAll("~1", "/").replaceAll("~0", "~")
    const child =
      jsonObject(current) && Object.hasOwn(current, key)
        ? current[key]
        : jsonArray(current) && /^(?:0|[1-9][0-9]*)$/u.test(key)
          ? current[Number(key)]
          : undefined

    if (child === undefined) {
      throw new Error(`Missing JSON Pointer ${pointer}.`)
    }

    return child
  })
}

export const bundleOpenApi = (
  entryFile: string,
  artifact: string,
  files: Readonly<Record<string, string>>,
) => {
  const root = parseObject(artifact)
  const documents = {
    ...Record.map(files, (contents, file) => {
      try {
        return parseObject(contents)
      } catch (cause) {
        throw new Error(`Invalid JSON at ${file}: ${String(cause)}`)
      }
    }),
    [entryFile]: root,
  }
  const components = jsonObject(root.components) ? root.components : {}
  const schemas = jsonObject(components.schemas) ? components.schemas : {}
  const namePrefix = Array.reduce(Object.keys(schemas), "_stato_bundle_", (prefix, name) => {
    return name.startsWith(prefix) ? `${name}_` : prefix
  })

  const rewrite = (
    value: Schema.Json,
    location: Location,
    entries: ReadonlyArray<Entry>,
    depth: number,
    inSchema: boolean,
    names = false,
  ): Rewrite => {
    if (depth > 128) {
      throw new Error(`Excessive nesting at ${location.file}#${location.pointer}.`)
    }

    if (jsonObject(value)) {
      return Array.reduce(
        Object.entries(value),
        { value: {}, entries } satisfies Rewrite,
        (state: Rewrite, [key, child]) => {
          const pointer = `${location.pointer}/${escape(key)}`
          const at = { ...location, pointer }
          let rewritten: Rewrite
          if (!names && key === "$ref" && typeof child === "string" && inSchema) {
            try {
              const [pathname = "", ...parts] = child.split("#")
              const target = {
                file: resolveFile(location.file, decodeURIComponent(pathname)),
                pointer: decodeURIComponent(parts.join("#")),
              }

              if (!Object.hasOwn(documents, target.file)) {
                throw new Error(`Select ${target.file} in files.`)
              }

              const source = select(documents[target.file] ?? {}, target.pointer)
              if (!jsonObject(source) && typeof source !== "boolean") {
                throw new Error("The referenced value must be a Schema Object or boolean schema.")
              }

              if (
                target.file === entryFile &&
                /^\/components\/schemas\/(?:[^~/]|~[01])+$/u.test(target.pointer)
              ) {
                rewritten = { value: `#${target.pointer}`, entries: state.entries }
              } else {
                const known = state.entries.find((entry) => {
                  return (
                    entry.location.file === target.file && entry.location.pointer === target.pointer
                  )
                })
                const name =
                  known?.name ??
                  `${namePrefix}${createHash("sha256")
                    .update(JSON.stringify([target.file, target.pointer]))
                    .digest("hex")}`
                rewritten = {
                  value: `#/components/schemas/${name}`,
                  entries: known
                    ? state.entries
                    : [...state.entries, { name, location: target, source }],
                }
              }
            } catch (cause) {
              throw new Error(
                `Invalid reference ${child} at ${at.file}#${at.pointer}: ${String(cause)}`,
              )
            }
          } else if (!names && inline.includes(key)) {
            rewritten = { value: child, entries: state.entries }
          } else {
            const schema =
              inSchema ||
              location.pointer === "/components/schemas" ||
              (key === "schema" &&
                /^\/paths\/[^/]+\/(?:parameters|(?:get|put|post|delete|options|head|patch|trace)\/)/u.test(
                  location.pointer,
                ))
            rewritten = rewrite(
              child,
              at,
              state.entries,
              depth + 1,
              schema,
              !names &&
                (pointer === "/components/schemas" || (inSchema && dictionaries.includes(key))),
            )
          }

          return {
            value: { ...(jsonObject(state.value) ? state.value : {}), [key]: rewritten.value },
            entries: rewritten.entries,
          }
        },
      )
    }

    if (jsonArray(value)) {
      return Array.reduce(
        value,
        { value: [], entries } satisfies Rewrite,
        (state: Rewrite, item, index) => {
          const rewritten = rewrite(
            item,
            { ...location, pointer: `${location.pointer}/${index}` },
            state.entries,
            depth + 1,
            inSchema,
          )

          return {
            value: [...(jsonArray(state.value) ? state.value : []), rewritten.value],
            entries: rewritten.entries,
          }
        },
      )
    }

    return { value, entries }
  }

  const initial = rewrite(root, { file: entryFile, pointer: "" }, [], 0, false)
  const collect = (
    index: number,
    entries: ReadonlyArray<Entry>,
    bundled: Schema.JsonObject,
  ): Schema.JsonObject => {
    const entry = entries[index]
    if (!entry) {
      return bundled
    }
    if (index >= 512) {
      throw new Error("An OpenAPI bundle may reference at most 512 additional schemas.")
    }

    const result = rewrite(entry.source, entry.location, entries, 0, true)
    const value = jsonObject(result.value) ? result.value : { allOf: [result.value] }

    return collect(index + 1, result.entries, {
      ...bundled,
      [entry.name]: { ...value, "x-stato-bundle-source": entry.location },
    })
  }
  const output = jsonObject(initial.value) ? initial.value : root
  const outputComponents = jsonObject(output.components) ? output.components : {}
  const outputSchemas = jsonObject(outputComponents.schemas) ? outputComponents.schemas : {}

  return JSON.stringify(
    {
      ...output,
      components: { ...outputComponents, schemas: collect(0, initial.entries, outputSchemas) },
    },
    null,
    2,
  )
}
