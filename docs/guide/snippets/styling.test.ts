import { expect, it } from "vitest"
import { css } from "@sigil/design"
import { box, text } from "@sigil/design/terminal"
import { h, renderUnsafe } from "sigil/dom"
import { signal } from "sigil/signal"

it("typed styles in the builder, picked by a reactive class", () => {
  const live = signal(false)
  const container = document.createElement("div")

  const badge = {
    paddingInline: "sm",
    borderRadius: "full",
    fontSize: "caption",
  } as const
  const styles = {
    live: css.class(badge, { backgroundColor: "ok" }),
    paused: css.class(badge, { backgroundColor: "warn" }),
  }

  renderUnsafe(
    h.button(
      {
        class: () => (live() ? styles.live : styles.paused),
        onClick: () => live.update((on) => !on),
      },
      "toggle",
    ),
    container,
  )
  const button = container.querySelector("button")!
  button.click()

  expect(button.className).toBe(styles.live)
  expect(styles.live).not.toBe(styles.paused)
})

it("the preset rejects values outside the design system", () => {
  css.class({ color: "muted", padding: "lg" })
  // @ts-expect-error `color` takes a role (`text`, `muted`, `brand`…), not a hex
  css.class({ color: "#ff0000" })
  // @ts-expect-error `padding` takes a spacing token
  css.class({ padding: "13px" })
  // @ts-expect-error `float` is not in the preset
  css.class({ float: "left" })
})

it("the same tokens drawn in a terminal", () => {
  const frame = box({
    $frame: { border: "$cyan-400", corners: "md", padX: "sm" },
    $layout: { flow: "stackX", gap: "sm" },
  })
  const ok = text({ $text: { color: "$green-400", weight: "strong" } })

  expect(frame).toEqual({
    border: "round",
    borderColor: "cyan",
    paddingX: 1,
    direction: "row",
    gap: 1,
  })
  expect(ok).toEqual({ color: "green", bold: true })
})
