import { assert } from "@effect/vitest"
import { Effect, Schema } from "effect"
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

const checkMarkdownCopy = Effect.fn("test.checkMarkdownCopy")(function* (
  browser: Browser,
  address: string,
) {
  const page = yield* Effect.tryPromise(() => {
    return browser.newPage({ permissions: ["clipboard-read", "clipboard-write"] })
  })
  yield* Effect.tryPromise(() => {
    return page.goto(address)
  })
  const link = page.getByRole("link", { name: "View Markdown" })
  const copy = page.getByRole("button", { name: "Copy Markdown" })
  const href = yield* Effect.tryPromise(() => {
    return link.getAttribute("href")
  })

  if (href === null) {
    return yield* Effect.die("Expected a published Markdown URL.")
  }

  const markdownUrl = new URL(href, address).href
  const published = yield* Effect.tryPromise(() => {
    return page.evaluate(async (url) => {
      return (await fetch(url)).text()
    }, markdownUrl)
  })
  assert.isNotEmpty(published)
  assert.notInclude(published, 'source="copy-example.sh"')
  yield* Effect.tryPromise(() => {
    return copy.press("Enter")
  })
  yield* Effect.tryPromise(() => {
    return page.getByRole("status").filter({ hasText: "Markdown copied." }).waitFor()
  })
  assert.strictEqual(
    yield* Effect.tryPromise(() => {
      return page.evaluate(() => {
        return navigator.clipboard.readText()
      })
    }),
    published,
  )
  assert.strictEqual(page.url(), address)

  const failure = page.getByRole("status").filter({ hasText: "Open View Markdown" })
  yield* Effect.tryPromise(() => {
    return page.route(markdownUrl, (route) => {
      return route.fulfill({ status: 503 })
    })
  })
  yield* Effect.tryPromise(() => {
    return copy.click()
  })
  yield* Effect.tryPromise(() => {
    return failure.waitFor()
  })
  yield* Effect.tryPromise(() => {
    return page.unroute(markdownUrl)
  })
  yield* Effect.tryPromise(() => {
    return page.evaluate(() => {
      const deny = () => {
        return Promise.reject(new DOMException("Clipboard denied", "NotAllowedError"))
      }
      Object.defineProperty(navigator, "clipboard", { value: { write: deny, writeText: deny } })
    })
  })
  yield* Effect.tryPromise(() => {
    return copy.click()
  })
  yield* Effect.tryPromise(() => {
    return failure.waitFor()
  })
  yield* Effect.tryPromise(() => {
    return link.click()
  })
  assert.strictEqual(page.url(), markdownUrl)
  yield* Effect.tryPromise(() => {
    return page.context().close()
  })

  const staticPage = yield* Effect.tryPromise(() => {
    return browser.newPage({ javaScriptEnabled: false })
  })
  yield* Effect.tryPromise(() => {
    return staticPage.goto(address)
  })
  assert.strictEqual(
    yield* Effect.tryPromise(() => {
      return staticPage.getByRole("button", { name: "Copy Markdown" }).count()
    }),
    0,
  )
  yield* Effect.tryPromise(() => {
    return staticPage.getByRole("link", { name: "View Markdown" }).click()
  })
  assert.strictEqual(staticPage.url(), markdownUrl)
  yield* Effect.tryPromise(() => {
    return staticPage.context().close()
  })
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
  const siteManifest: unknown = yield* Effect.tryPromise(async () => {
    const response = await page.request.get(`${base}stato-site.json`)

    assert.isTrue(response.ok())

    return response.json()
  })
  // Published archives predating sharded search returned one heading hit per page.
  const sharded = Schema.is(Schema.Struct({ search: Schema.Struct({ directory: Schema.String }) }))(
    siteManifest,
  )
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
      .filter({ hasText: sharded ? /^2 results$/ : /^1 result$/ })
      .waitFor()
  })
  const results = page.locator("#search-results a")
  const fragments = yield* Effect.tryPromise(() => {
    return results.evaluateAll((links) => {
      return links
        .map((link) => {
          return new URL(link.getAttribute("href") ?? "", document.baseURI).hash
        })
        .sort()
    })
  })

  assert.deepEqual(
    fragments,
    sharded ? ["#uniqueheadingtoken", "#uniqueheadingtoken-2"] : ["#uniqueheadingtoken"],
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

  if (alias !== undefined) {
    yield* checkMarkdownCopy(browser, `${base}copy/`)
    yield* checkMarkdownCopy(browser, `${base}reference/user/`)
  }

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
