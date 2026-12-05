/** A small browser boundary shared by static pages and hydrated search. Runs before CSS. */
export const themeResource = {
  fileName: "stato-theme.js",
  contentType: "text/javascript; charset=utf-8",
  content: `(() => {
  const page = document.documentElement
  const site = new URL(".", document.currentScript.src).pathname
  const key = "stato:theme:" + site

  const apply = (value) => {
    const theme = value === "light" || value === "dark" ? value : "system"
    page.dataset.statoTheme = theme
    document.querySelectorAll("[data-stato-set-theme]").forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.statoSetTheme === theme))
    })
    return theme
  }

  let stored
  try {
    stored = localStorage.getItem(key)
  } catch {
    // The preference still works for the open page.
  }

  apply(stored)
  document.addEventListener("DOMContentLoaded", () => apply(page.dataset.statoTheme))
  document.addEventListener("toggle", (event) => {
    if (event.target instanceof Element && event.target.matches(".stato-theme-picker")) {
      apply(page.dataset.statoTheme)
    }
  }, true)

  document.addEventListener("click", (event) => {
    if (!(event.target instanceof Element)) {
      return
    }

    const option = event.target.closest("button[data-stato-set-theme]")
    if (!option) {
      return
    }

    const theme = apply(option.dataset.statoSetTheme)
    try {
      localStorage.setItem(key, theme)
    } catch {
      // Storage is optional.
    }

    const picker = option.closest("details")
    if (picker) {
      picker.open = false
      picker.querySelector("summary")?.focus()
    }
  })
})()`,
}

export const themeScript = (base: string, enabled: boolean) => {
  return enabled ? `<script src="${base}${themeResource.fileName}"></script>` : ""
}
