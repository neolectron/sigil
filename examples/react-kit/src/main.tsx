/** @jsxImportSource react */
import { Context } from "effect"
import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { SigilProvider } from "@sigil/react"
import { watch } from "sigil/signal"
import { App } from "./App.tsx"
import { clicks } from "./clicks.ts"
import "./styles.css"

watch(() => {
  document.title = `${clicks()} clicks · sigil kit in React`
})

createRoot(document.getElementById("app")!).render(
  <StrictMode>
    <SigilProvider services={Context.empty()}>
      <App />
    </SigilProvider>
  </StrictMode>,
)
