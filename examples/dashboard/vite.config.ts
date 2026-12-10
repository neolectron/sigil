import { design } from "@sigil/design/vite"
import { sigil } from "@sigil/vite"
import { defineConfig } from "vite"
import { quotesServer } from "./src/quotesServer.ts"

export default defineConfig({ plugins: [sigil(), design(), quotesServer()] })
