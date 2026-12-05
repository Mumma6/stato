import { assert } from "@effect/vitest"
import { Effect } from "effect"
import { chromium } from "playwright-core"

/** Exercise reader-visible behavior in the production preview of the installed archive. */
export const checkReleaseBrowser = Effect.fn("test.checkReleaseBrowser")(function* (base: string) {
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

  const page = yield* Effect.tryPromise(() => {
    return browser.newPage()
  })
  yield* Effect.tryPromise(() => {
    return page.goto(`${base}search/`, { waitUntil: "networkidle" })
  })
  yield* Effect.tryPromise(() => {
    return page.keyboard.press("Tab")
  })
  yield* Effect.tryPromise(() => {
    return page.keyboard.press("Enter")
  })
  yield* Effect.tryPromise(() => {
    return page.locator("main:focus").waitFor({ timeout: 5000 })
  })
  yield* Effect.tryPromise(() => {
    return page.getByRole("searchbox").fill("UniqueHeadingToken")
  })
  yield* Effect.tryPromise(() => {
    return page.waitForURL((url) => {
      return url.searchParams.get("q") === "UniqueHeadingToken"
    })
  })
  yield* Effect.tryPromise(() => {
    return page
      .getByRole("status")
      .filter({ hasText: /^1 result$/ })
      .waitFor()
  })
  const results = page.locator("#search-results a")
  assert.strictEqual(
    yield* Effect.tryPromise(() => {
      return results.count()
    }),
    1,
  )
  yield* Effect.tryPromise(() => {
    return results.first().click()
  })
  yield* Effect.tryPromise(() => {
    return page.locator("#uniqueheadingtoken").waitFor()
  })
  assert.strictEqual(
    yield* Effect.tryPromise(() => {
      return page.locator("#uniqueheadingtoken-2").count()
    }),
    1,
  )

  const mobile = yield* Effect.tryPromise(() => {
    return browser.newPage({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } })
  })
  yield* Effect.tryPromise(() => {
    return mobile.goto(page.url())
  })
  const menu = mobile.locator("summary", { hasText: "Browse docs" })
  const navigation = mobile.getByRole("navigation", {
    name: "Documentation pages",
    includeHidden: true,
  })
  assert.strictEqual(
    yield* Effect.tryPromise(() => {
      return navigation.count()
    }),
    1,
  )
  assert.isFalse(
    yield* Effect.tryPromise(() => {
      return navigation.isVisible()
    }),
  )
  yield* Effect.tryPromise(() => {
    return menu.focus()
  })
  yield* Effect.tryPromise(() => {
    return mobile.keyboard.press("Enter")
  })
  assert.isTrue(
    yield* Effect.tryPromise(() => {
      return navigation.isVisible()
    }),
  )
  yield* Effect.tryPromise(() => {
    return menu.press("Enter")
  })
  yield* Effect.tryPromise(() => {
    return mobile.setViewportSize({ width: 1280, height: 900 })
  })
  assert.isTrue(
    yield* Effect.tryPromise(() => {
      return navigation.isVisible()
    }),
  )
})
