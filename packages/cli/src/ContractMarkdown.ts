import type { compareContractImpact } from "@stato/core/contract-impact"
import type { DeclarationKey } from "@stato/core/declaration-catalog"
import { Array, type Effect } from "effect"

type Impact = Effect.Success<ReturnType<typeof compareContractImpact>>

interface EditionLinks {
  readonly base: string
  readonly directory: string
  readonly origin?: string
}

const text = (value: string) => {
  return value.replace(/[\s\p{Cc}]+/gu, " ").replace(/[\\`*_{}[\]<>#!|&~]/gu, "\\$&")
}

const destination = (value: string) => {
  return encodeURIComponent(value.toWellFormed())
}

const labelFor = (key: DeclarationKey) => {
  const path = Array.map(key.path, ({ key }) => {
    return key
  }).join(".")

  return text(path === "" ? `${key.name} (${key.kind})` : `${key.name} (${path})`)
}

const linkFor = (
  edition: EditionLinks | undefined,
  route: string | undefined,
  label: string,
  fragment?: string,
  html = true,
) => {
  if (edition === undefined || route === undefined || !route.startsWith(edition.base)) {
    return `${label} unavailable`
  }

  const trailing = fragment === undefined ? "" : `#${destination(fragment)}`
  const local = route.slice(edition.base.length) + (html ? "index.html" : "")
  const relative = Array.map(
    Array.filter([...edition.directory.split("/"), ...local.split("/")], (segment) => {
      return segment !== ""
    }),
    destination,
  ).join("/")
  const target =
    edition.origin === undefined
      ? relative.startsWith("../")
        ? relative
        : `./${relative}`
      : new URL(route, edition.origin).href

  return `[${label}](<${target}${trailing}>)`
}

const verdicts = [
  ["potentially-breaking", "Potentially breaking"],
  ["compatible-change", "Compatible changes"],
  ["unclassified", "Needs review"],
] as const

export const renderContractMarkdown = (
  report: Impact,
  policy: string,
  ok: boolean,
  baseline: EditionLinks,
  candidate?: EditionLinks,
) => {
  const uncovered = Array.filter(report.uses, ({ coverage }) => {
    return coverage === "uncovered"
  }).length
  const unchecked = Array.reduce(report.uses, 0, (total, { examples }) => {
    return (
      total +
      Array.filter(examples ?? [], ({ status }) => {
        return status === "stale" || status === "unexercised"
      }).length
    )
  })
  const lines = [
    "# Contract review",
    "",
    `Package ${text(report.package)} · Baseline ${text(report.before)} · Candidate ${report.candidate.state === "published" ? text(report.candidate.release) : "incomplete"}`,
    "",
    `Policy ${text(policy)} · ${ok ? "passed" : "failed"}`,
    "",
    ...Array.flatMap(verdicts, ([verdict, title]) => {
      const findings = Array.filter(report.wire, (finding) => {
        return finding.verdict === verdict
      })

      return [
        `## ${title} (${findings.length})`,
        "",
        ...Array.map(findings, (finding) => {
          const prior = linkFor(
            baseline,
            finding.before?.path,
            "Baseline evidence",
            undefined,
            false,
          )
          const next = linkFor(
            candidate,
            finding.after?.path,
            "Candidate evidence",
            undefined,
            false,
          )
          const pointer = finding.after?.pointer ?? finding.before?.pointer
          return `- ${labelFor(finding.operation)} · ${text(finding.direction)} · ${text(finding.rule)} · ${prior} · ${next}${pointer === undefined ? "" : ` · ${text(pointer)}`}${"reason" in finding ? ` · ${text(finding.reason)}` : ""}`
        }),
        "",
      ]
    }),
    `## Declaration changes (${report.changes.length})`,
    "",
    ...Array.map(report.changes, (change) => {
      const prior =
        change.kind === "changed"
          ? change.before
          : change.kind === "removed"
            ? change.record
            : undefined
      const next =
        change.kind === "changed"
          ? change.after
          : change.kind === "added"
            ? change.record
            : undefined
      const key = change.kind === "changed" ? change.before.key : change.record.key
      return `- ${labelFor(key)} · ${change.kind} · ${linkFor(baseline, prior?.citation.route, "Baseline", prior?.citation.fragment)} · ${linkFor(candidate, next?.citation.route, "Candidate", next?.citation.fragment)}`
    }),
    "",
    `## Affected documentation (${report.uses.length})`,
    "",
    `Uncovered guides (${uncovered}) · Unchecked examples (${unchecked})`,
    "",
    ...Array.flatMap(report.uses, ({ key, citation, candidate: state, coverage, examples }) => {
      const links =
        state === "observed"
          ? linkFor(candidate, citation.route, "Candidate", citation.fragment)
          : `${linkFor(baseline, citation.route, "Baseline", citation.fragment)} · Candidate unavailable`
      return [
        `- ${labelFor(key)} · ${links}${coverage === undefined ? "" : ` · ${coverage}`}`,
        ...Array.map(examples ?? [], (example) => {
          return `  - ${text(example.source)} · ${example.status}${example.status === "failed" ? ` · ${text(example.diagnostic.detail)}` : ""}`
        }),
      ]
    }),
    "",
    `## Unmatched diagnostics (${report.unmatchedDiagnostics.length})`,
    "",
    ...Array.map(report.unmatchedDiagnostics, ({ code, source, detail }) => {
      return `- ${text(code)} · ${text(source)}${detail === undefined ? "" : ` · ${text(detail)}`}`
    }),
    "",
  ]

  return lines.join("\n")
}
