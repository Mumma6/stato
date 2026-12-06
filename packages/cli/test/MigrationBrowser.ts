import { assert } from "@effect/vitest"
import { Effect } from "effect"
import { chromium } from "playwright-core"

export const checkMigrationBrowser = Effect.fn("test.checkMigrationBrowser")(function* (
  url: string,
) {
  const browser = yield* Effect.acquireRelease(
    Effect.tryPromise(() => {
      const executablePath = process.env.STATO_BROWSER_EXECUTABLE

      return chromium.launch(executablePath ? { executablePath } : {})
    }),
    (browser) => {
      return Effect.promise(() => {
        return browser.close()
      })
    },
  )

  yield* Effect.forEach([390, 1280], (width) => {
    return Effect.gen(function* () {
      const page = yield* Effect.tryPromise(() => {
        return browser.newPage({ javaScriptEnabled: false, viewport: { width, height: 900 } })
      })
      const pageUrl = `${url}docs/introduction`
      const legacy = "connect--understand--improve-memory--verify-changes"
      const canonical = "connect-understand-improve-memory-verify-changes"
      yield* Effect.tryPromise(() => {
        return page.goto(`${pageUrl}#${legacy}`)
      })
      assert.strictEqual(new URL(page.url()).hash, `#${legacy}`)
      const target = page.locator(`h2[id="${canonical}"]:has(span[id="${legacy}"])`)
      assert.strictEqual(
        yield* Effect.tryPromise(() => {
          return target.count()
        }),
        1,
      )
      assert.isTrue(
        yield* Effect.tryPromise(() => {
          return target.isVisible()
        }),
      )
      yield* Effect.tryPromise(() => {
        return page.goto(`${pageUrl}/#${canonical}`)
      })
      assert.isTrue(
        yield* Effect.tryPromise(() => {
          return page.locator(`#${canonical}`).isVisible()
        }),
      )
      const diagram = page.getByRole("img", { name: "Workflow stages" })
      yield* Effect.tryPromise(() => {
        return diagram.scrollIntoViewIfNeeded()
      })
      yield* Effect.tryPromise(() => {
        return page.waitForFunction(() => {
          const image = document.querySelector(".stato-diagram img")

          return image instanceof HTMLImageElement && image.naturalWidth > 0
        })
      })
      assert.isTrue(
        yield* Effect.tryPromise(() => {
          return diagram.isVisible()
        }),
      )
      const details = yield* Effect.tryPromise(() => {
        return diagram.evaluate((image) => {
          return {
            width: document.documentElement.scrollWidth,
            loaded: image instanceof HTMLImageElement && image.naturalWidth > 0,
            hasOverflow:
              (image.parentElement?.scrollWidth ?? 0) > (image.parentElement?.clientWidth ?? 0),
          }
        })
      })
      assert.isAtMost(details.width, width)
      assert.isTrue(details.loaded)

      if (width === 390) {
        assert.isTrue(details.hasOverflow)
        yield* Effect.tryPromise(() => {
          return page.getByText("Browse docs", { exact: true }).press("Enter")
        })
      }

      yield* Effect.tryPromise(() => {
        return page.locator("#sidebar summary").filter({ hasText: /^SDK$/ }).press("Enter")
      })
      yield* Effect.tryPromise(() => {
        return page
          .locator("#sidebar summary")
          .filter({ hasText: /^SDK reference$/ })
          .press("Enter")
      })
      yield* Effect.tryPromise(() => {
        return page
          .locator("#sidebar summary")
          .filter({ hasText: /^Run markers$/ })
          .press("Enter")
      })
      yield* Effect.tryPromise(() => {
        return page
          .getByRole("navigation", { name: "Documentation pages" })
          .getByRole("link", { name: "workflow", exact: true })
          .press("Enter")
      })
      yield* Effect.tryPromise(() => {
        return page.waitForURL("**/docs/sdk/workflow/")
      })
      const current = page.locator('#sidebar a[aria-current="page"]')
      assert.strictEqual(
        yield* Effect.tryPromise(() => {
          return current.getAttribute("href")
        }),
        "/docs/sdk/workflow/",
      )
      const trail = page.getByRole("navigation", { name: "Breadcrumbs" })
      const trailText = yield* Effect.tryPromise(() => {
        return trail.textContent()
      })
      assert.match(trailText ?? "", /SDK[\s\S]*SDK reference[\s\S]*Run markers/)
      assert.strictEqual(
        yield* Effect.tryPromise(() => {
          return page.locator("a[rel=prev]").getAttribute("href")
        }),
        "/docs/sdk/set-properties/",
      )
      assert.strictEqual(
        yield* Effect.tryPromise(() => {
          return page.locator("a[rel=next]").getAttribute("href")
        }),
        "/docs/sdk/workflow-failure/",
      )
      yield* Effect.tryPromise(() => {
        return page.close()
      })
    })
  })

  const search = yield* Effect.tryPromise(() => {
    return browser.newPage()
  })
  yield* Effect.tryPromise(() => {
    return search.goto(`${url}search/?q=FlowmarkClient.workflow`, { waitUntil: "networkidle" })
  })
  const result = search.locator("#search-results a").first()
  assert.strictEqual(
    yield* Effect.tryPromise(() => {
      return result.getAttribute("href")
    }),
    "/docs/sdk/workflow/",
  )
  yield* Effect.tryPromise(() => {
    return search.getByRole("searchbox").fill("setProperties()")
  })
  yield* Effect.tryPromise(() => {
    return search.waitForURL((address) => {
      return address.searchParams.get("q") === "setProperties()"
    })
  })
  assert.strictEqual(
    yield* Effect.tryPromise(() => {
      return result.getAttribute("href")
    }),
    "/docs/sdk/set-properties/",
  )
  yield* Effect.tryPromise(() => {
    return search.getByRole("searchbox").fill("retryable")
  })
  yield* Effect.tryPromise(() => {
    return search.waitForURL((address) => {
      return address.searchParams.get("q") === "retryable"
    })
  })
  assert.strictEqual(
    yield* Effect.tryPromise(() => {
      return result.getAttribute("href")
    }),
    "/docs/sdk/workflow-failure/#field-retryable",
  )
})
