import { Schema } from "effect"
import { defineMarkdownComponent } from "stato-docs/components"
import { loanPolicy } from "./loan-policy.ts"

export default {
  LoanTerms: defineMarkdownComponent(
    Schema.Struct({ format: Schema.Literals(["book", "magazine"]) }),
    ({ format }) => {
      const policy = loanPolicy[format]
      const renewal =
        policy.renewals === 0 ? "Return by the due date." : `Renew up to ${policy.renewals} times.`

      return `## ${policy.title}\n\nBorrow for **${policy.days} days**. ${renewal}\n\n[Register for a library card](/register/).`
    },
  ),
}
