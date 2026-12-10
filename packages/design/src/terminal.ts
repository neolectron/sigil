import type { BoxProps, Color, TextStyle } from "@sigil/terminal"
import { createDesignObjectCss, createObjectBackend } from "yumcss/backends"
import type { DesignStyleObject } from "yumcss/design"
import { palette, preset } from "./index.ts"

/**
 * The preset lowered to `@sigil/terminal` props through yumcss's object
 * backend: the same `$frame` / `$layout` / `$text` objects a web component can
 * use, resolved against the same tokens, then converted declaration by
 * declaration. A declaration the terminal cannot draw throws instead of being
 * dropped.
 */

/** A terminal cell is about 8px wide and 16px tall, so the two axes round differently. */
const columns = (value: string) => Math.round(px(value) / 8)
const rows = (value: string) => Math.round(px(value) / 16)
const px = (value: string) => {
  if (!value.endsWith("px"))
    throw new Error(`@sigil/design/terminal: "${value}" is not a px length`)
  return Number.parseFloat(value)
}

/** A terminal has nine named colors: each palette color it draws picks one. */
const ansi = new Map<string, Color>([
  [palette.$white, "white"],
  [palette["$gray-400"], "gray"],
  [palette["$gray-500"], "gray"],
  [palette["$ink-950"], "black"],
  [palette["$blue-500"], "blue"],
  [palette["$red-400"], "red"],
  [palette["$green-400"], "green"],
  [palette["$amber-400"], "yellow"],
  [palette["$cyan-400"], "cyan"],
])
const color = (value: string): Color => {
  const name = ansi.get(value)
  if (name === undefined)
    throw new Error(`@sigil/design/terminal: ${value} has no terminal color`)
  return name
}

const convert = (prop: string, value: string): Record<string, unknown> => {
  switch (prop) {
    case "display":
      return {}
    case "flexDirection":
      return { direction: value === "row" ? "row" : "column" }
    case "paddingInline":
      return { paddingX: columns(value) }
    case "paddingBlock":
      return { paddingY: rows(value) }
    case "gap":
      return { gap: columns(value) }
    case "width":
      return { width: columns(value) }
    case "border":
      return { borderColor: color(value.split(" ").at(-1)!) }
    case "borderRadius":
      return { border: px(value) === 0 ? "single" : "round" }
    case "color":
      return { color: color(value) }
    case "backgroundColor":
      return { background: color(value) }
    case "fontWeight":
      return { bold: Number(value) >= 600 }
  }
  throw new Error(`@sigil/design/terminal: ${prop} has no terminal prop`)
}

const resolve = createDesignObjectCss(
  preset,
  createObjectBackend({ name: "sigil-terminal", convert }),
)

export type TerminalStyle = DesignStyleObject<typeof preset>

/**
 * `t.box(box({ $frame: { padX: "sm", border: "$cyan-400", corners: "md" } }), …)`.
 * The casts are safe because `convert` above writes only these props, with these types.
 */
export const box = (...styles: ReadonlyArray<TerminalStyle>): BoxProps =>
  resolve(...styles) as BoxProps

export const text = (...styles: ReadonlyArray<TerminalStyle>): TextStyle =>
  resolve(...styles) as TextStyle
