import type { Plugin } from "vite"
import { yumcssExtractVite } from "yumcss/vite"
import { preset } from "./index.ts"

/**
 * Compiles every `css.class({ … })` imported from `@sigil/design` to a class
 * string at build time and serves the atomic stylesheet as `yumcss:css`.
 */
export const design = (): Plugin => yumcssExtractVite(preset)
