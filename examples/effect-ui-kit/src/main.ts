import { Effect, Layer } from "effect"
import { BrowserHost } from "effect/ui/html"
import { App } from "./App.ts"

const Main = Layer.suspend(() =>
  BrowserHost.mount(App, {}, document.getElementById("app")!),
)

Layer.launch(Main).pipe(Effect.runFork)
