import { sigil } from "@sigil/vite"
import { defineConfig } from "vite"

export default defineConfig({ root: import.meta.dirname, plugins: [sigil()] })
