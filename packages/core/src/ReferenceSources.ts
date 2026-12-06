import { Schema } from "effect"
import { ExternalHttpUrl } from "./ExternalHttpUrl.js"

const SourceLink = Schema.Struct({
  label: Schema.Trim.check(Schema.isNonEmpty()),
  url: ExternalHttpUrl,
})

/** Links to the code behind a generated page. */
export const ReferenceSources = Schema.Struct({
  definition: SourceLink,
  selection: SourceLink,
})
