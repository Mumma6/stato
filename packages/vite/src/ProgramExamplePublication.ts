import * as path from "node:path"
import type { DeclarationRecord } from "@stato/core/declaration-catalog"
import { Array, HashMap, Option } from "effect"
import type { GuideCodeExample } from "./CodeExampleEvidence.js"
import type { Page } from "./content.js"
import type { VerifiedExample } from "./ExampleVerifier.js"
import { sourceDigest } from "./SourceDigest.js"

type ProgramExampleCheck = Extract<
  DeclarationRecord["facts"][number],
  { kind: "program-example-check" }
>

export const programCheckFacts = (
  verified: ReadonlyArray<VerifiedExample>,
  pages: ReadonlyArray<Page>,
  root: string,
  content: string,
) => {
  const sources = Array.groupBy(
    Array.filter(verified, ({ source }) => {
      return source !== "" && !path.isAbsolute(source) && !source.split(path.sep).includes("..")
    }),
    ({ source }) => {
      return source.split(path.sep).join("/")
    },
  )
  const authored = HashMap.fromIterable(
    Array.map(pages, ({ document, markdown }) => {
      const file =
        document.mount === undefined
          ? path.resolve(content, document.source)
          : path.resolve(document.mount.root, document.mount.sourcePath)
      const relative = path.relative(root, file).split(path.sep).join("/")

      return [document.id, { relative, markdown }] as const
    }),
  )

  return (
    guideId: string,
    included: ReadonlyArray<GuideCodeExample>,
  ): DeclarationRecord["facts"] => {
    if (verified.length === 0) {
      return []
    }

    const matching = (
      source: string,
      sha256: string,
      via: ProgramExampleCheck["via"],
    ): ReadonlyArray<ProgramExampleCheck> => {
      return Array.flatMap(sources[source] ?? [], (check) => {
        return check.sha256 === sha256 ? [{ kind: "program-example-check", ...check, via }] : []
      })
    }
    const guide = Option.getOrUndefined(HashMap.get(authored, guideId))
    const checks = [
      ...(guide === undefined || sources[guide.relative] === undefined
        ? []
        : matching(guide.relative, sourceDigest(guide.markdown), "authored-guide")),
      ...Array.flatMap(included, ({ source, sha256 }) => {
        return source === undefined || sha256 === undefined
          ? []
          : matching(source, sha256, "included-source")
      }),
    ]

    return checks.length === 0
      ? [
          {
            kind: "program-example-coverage",
            state: "unavailable",
            reason:
              "No checked source matches this published guide or a complete included TypeScript file.",
          },
        ]
      : Array.dedupeWith(checks, (left, right) => {
          return left.source === right.source && left.fenceLine === right.fenceLine
        })
  }
}
