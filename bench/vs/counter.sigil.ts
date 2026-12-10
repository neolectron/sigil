import { h, renderUnsafe } from "sigil/dom"
import { signal } from "sigil/signal"

const count = signal(0)

renderUnsafe(
  h.button({ onClick: () => count.update((n) => n + 1) }, "clicked ", count),
  document.getElementById("app")!,
)
