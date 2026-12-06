import { assert } from "@effect/vitest"
import { Effect } from "effect"
import { type Browser, chromium } from "playwright-core"

const checkCopyOnlyPage = Effect.fn("test.checkCopyOnlyPage")(function* (
  browser: Browser,
  base: string,
) {
  // A fresh context measures the full cost even after an explorer page has cached shared assets.
  const page = yield* Effect.tryPromise(() => {
    return browser.newPage({ permissions: ["clipboard-read", "clipboard-write"] })
  })
  yield* Effect.tryPromise(() => {
    return page.goto(`${base}copy/`, { waitUntil: "networkidle" })
  })

  const copy = page.getByRole("button", { name: "Copy code" })
  yield* Effect.tryPromise(() => {
    return copy.focus()
  })
  yield* Effect.tryPromise(() => {
    return page.keyboard.press("Enter")
  })
  yield* Effect.tryPromise(() => {
    return page.getByRole("status").filter({ hasText: "Code copied." }).waitFor()
  })
  const copied = yield* Effect.tryPromise(() => {
    return page.evaluate(() => {
      return navigator.clipboard.readText()
    })
  })
  assert.strictEqual(copied, 'echo "<ready> & done"')

  const scriptBytes = yield* Effect.tryPromise(() => {
    return page.evaluate(() => {
      return performance.getEntriesByType("resource").reduce((bytes, entry) => {
        return entry instanceof PerformanceResourceTiming &&
          new URL(entry.name).pathname.endsWith(".js")
          ? bytes + entry.decodedBodySize
          : bytes
      }, 0)
    })
  })
  assert.isFalse(
    yield* Effect.tryPromise(() => {
      return page.evaluate(() => {
        return "statoSchemaFixtureLoaded" in globalThis
      })
    }),
  )

  assert.isAbove(scriptBytes, 0)
  assert.isBelow(
    scriptBytes,
    12 * 1024,
    "A static code block should only load its small clipboard helper",
  )
  yield* Effect.tryPromise(() => {
    return page.evaluate(() => {
      Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true })
    })
  })
  yield* Effect.tryPromise(() => {
    return copy.click()
  })
  yield* Effect.tryPromise(() => {
    return page
      .getByRole("status")
      .filter({ hasText: "Copy failed. Select and copy the code manually." })
      .waitFor()
  })
  assert.isTrue(
    yield* Effect.tryPromise(() => {
      return copy.isEnabled()
    }),
  )
})

/** Exercise reader-visible behavior in the production preview of the installed archive. */
export const checkReleaseBrowser = Effect.fn("test.checkReleaseBrowser")(function* (
  base: string,
  alias?: string,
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
    return page.getByRole("searchbox").fill("UniqueHedaingToken")
  })
  yield* Effect.tryPromise(() => {
    return page
      .getByRole("status")
      .filter({ hasText: /^1 close match$/ })
      .waitFor()
  })
  yield* Effect.tryPromise(() => {
    return page.getByText("Matched “UniqueHeadingToken”", { exact: true }).waitFor()
  })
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
  assert.isFalse(
    yield* Effect.tryPromise(() => {
      return page.locator(".stato-sidebar-toggle").isVisible()
    }),
  )
  assert.isTrue(
    yield* Effect.tryPromise(() => {
      return page.getByRole("navigation", { name: "Documentation pages" }).isVisible()
    }),
  )

  if (
    yield* Effect.tryPromise(() => {
      return page.locator("[data-stato-explorer]").count()
    })
  ) {
    yield* Effect.tryPromise(() => {
      return page.getByRole("button", { name: "Try this schema" }).click()
    })
    assert.isTrue(
      yield* Effect.tryPromise(() => {
        return page.evaluate(() => {
          return "statoSchemaFixtureLoaded" in globalThis
        })
      }),
    )
  }
  yield* checkCopyOnlyPage(browser, base)

  const mobile = yield* Effect.tryPromise(() => {
    return browser.newPage({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } })
  })
  yield* Effect.tryPromise(() => {
    return mobile.goto(page.url())
  })
  if (alias) {
    const suffix = "?from=bookmark#uniqueheadingtoken-2"
    yield* Effect.tryPromise(() => {
      return page.goto(`${base}${alias}${suffix}`)
    })
    yield* Effect.tryPromise(() => {
      return page.waitForURL(`${base}${suffix}`)
    })
    yield* Effect.tryPromise(() => {
      return mobile.goto(`${base}${alias}${suffix}`)
    })
    assert.strictEqual(mobile.url(), `${base}${alias}${suffix}`)
    assert.strictEqual(
      yield* Effect.tryPromise(() => {
        return mobile.locator(":target").getAttribute("id")
      }),
      "uniqueheadingtoken-2",
    )
    assert.strictEqual(
      yield* Effect.tryPromise(() => {
        return mobile.locator("footer").textContent()
      }),
      "Reader handbook",
    )
  }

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
  const markdown = mobile.getByRole("link", { name: "View Markdown" })
  const reading = yield* Effect.tryPromise(async () => {
    await markdown.focus()
    await markdown.press("Enter")
    await mobile.waitForURL(`${base}index.md`)
    return mobile.locator("body").textContent()
  })
  assert.include(reading ?? "", "Läsarens guide · 日本語")
})
