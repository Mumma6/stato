import { createHash } from "node:crypto"
import { type Document, type EditionOptions, guideIdentity } from "@stato/core"

export const stableEditionPage = (identity: string) => {
  return /^(?:guide:|schema:|http-api:|rpc:|openapi:|cli:|typescript:)/u.test(identity)
}

export const editionPageAnchor = (
  edition: Pick<EditionOptions, "package" | "locale">,
  identity: string,
) => {
  return `page-${createHash("sha256")
    .update(JSON.stringify([edition.package, edition.locale, identity]))
    .digest("hex")}`
}

export const editionPageLink = (edition: EditionOptions, document: Document) => {
  const identity = document.reference ?? guideIdentity(document)

  return identity === undefined || !stableEditionPage(identity)
    ? "/editions/"
    : `/editions/#${editionPageAnchor(edition, identity)}`
}
