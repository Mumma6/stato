---
title: Change an API contract
description: Change one request rule and find out which parts of your API manual update and which example needs your attention.
---

A library issues reader cards with `POST /readers`. Its guide shows a request for a reader named `Al`. What happens to that guide when the API starts requiring three characters?

[Download the library project](/stato-example-effect-http-api-1.0.0.tgz) and open the extracted `package` directory. Use Node 24.15 or later in the 24.x series, or Node 26 or later. The project includes its Effect definitions and selects the published Stato package.

```sh
npm install
npm run build
npm run dev
```

## Try the current contract

Open the address printed by Stato and follow **Register a reader**. The guide shows the request and embeds the field reference. Open the Schema form, enter `Al` and choose **Validate input**. The starting contract accepts that name.

## Change one rule

In `definitions/catalog-api.ts`, find `RegisterReader`. Change `Schema.isMinCodePoints(2)` to `Schema.isMinCodePoints(3)` and save. Keep the dev server running. Leave the Markdown as it is.

| Open in the running example       | What to look for                                                                                              |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| The **Register a reader** guide   | The embedded field table shows the new minimum. The example still says `Al`.                                  |
| **Open the field reference**      | The canonical Schema page gives the same rule for `name`.                                                     |
| **Download the OpenAPI contract** | The request body for `POST /readers` references `RegisterReader`. Its `name` property now has `minLength: 3`. |
| The Schema form in the guide      | Enter `Al` again to see the validation error. Enter `Ada` to see a valid request.                             |

The example uses `isMinCodePoints` because OpenAPI measures string length in Unicode code points. For example, `📚` counts as one. Effect’s `isMinLength` measures JavaScript string length, where that emoji counts as two. Use the check that matches your API’s intended rule.

## Catch the stale request before publishing

In a second terminal, run `npm run check`. The JSON fence in `content/register.md` displays `requests/register-reader.json` and asks Stato to check it against the selected `RegisterReader` Schema. The endpoint's original decoder rejects the two-character name. The diagnostic names the guide, the JSON file and the failing `name` field. `npm run build` runs the same check before writing the site.

Edit `requests/register-reader.json` and change `"Al"` to `"Ada"`. Rebuild, then run `npm run preview`. Open the guide again. The request readers can copy is the same one that passed the build.

Only the contract and the stale example needed edits. The field table, Schema reference and wire format were generated. You still decide how to explain a change to your readers.

To apply this to your project, [connect your existing Effect API](./document-an-effect-api.md) and [check a JSON example against a Schema](./verified-examples.md#check-a-json-example-against-a-schema).

## Keep the evidence for each release

To publish a declaration catalog, configure `declarationCatalog` with the package name and the release being documented. Keep each release's `stato-declarations.json` with its published output. The package-qualified identity can survive a reference or keyed guide moving to a new URL. A changed description is a documentation change. An entry present in only one catalog is a difference in published coverage and needs more evidence before drawing a conclusion about the API.

Keep `stato-urls.json` too. It records aliases and heading IDs for checking whether existing bookmarks still work.

### Interpret a wire finding

Review the request and response separately. Raising a request's minimum length may reject inputs that clients could previously send. Lowering a response's minimum length may expose clients to values outside the old contract. Each finding identifies the operation, direction and JSON Pointer in the two matching OpenAPI files.

The wire rules cover equivalent HTTP slots with supported primitive types, fixed-property objects, requiredness and simple inclusive bounds. Treat recursion, unsupported keywords, missing or mismatched artifacts, and behavioral changes behind an Effect transformation as review items. A wire finding describes the published contract and does not determine the release version.

### Follow the impact to examples

A selected request Schema can affect an operation that uses it and guides that link to the operation, link to the Schema or embed it. In the review, follow these recorded links back to the selected declaration. A guide that links to a contract without running a relevant example appears as uncovered.

Keep the output of `stato check --json` when a candidate fails. A review against the last successful catalog can match the diagnostic to the guide's JSON file and field. Other checks from the older build are stale until the candidate runs them successfully. Fix the failed input, rebuild, and use the fresh catalog to confirm which checks passed.

### Write a review summary in CI

Download the previous release's saved documentation build into `artifacts/baseline`. Build the candidate in the current job and place its output in `artifacts/candidate`. Run the following command from the directory containing both artifact directories, using the same installed Stato CLI as the documentation build.

```sh
stato check-contracts artifacts/baseline \
  --candidate artifacts/candidate \
  --package @example/catalog \
  --format markdown > contract-review.md
```

Upload the Markdown and retain the saved builds at the same relative paths so reviewers can follow links offline. If you have published the candidate to a preview, add `--preview-origin https://preview.example.com` to link candidate citations there. Stato keeps the nested deployment base from the build. The summary shows when a candidate or citation is unavailable. Use the same `--fail-on` settings as for JSON when CI should fail on findings.
