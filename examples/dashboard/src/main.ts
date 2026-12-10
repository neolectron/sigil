import { Effect, Layer } from "effect"
import { render } from "sigil/dom"
import { App } from "./App.ts"
import { Market } from "./Market.ts"
import "./styles.css"

Layer.launch(
  Layer.effectDiscard(
    render(App(undefined), document.getElementById("app")!),
  ).pipe(Layer.provide(Market.layer)),
).pipe(Effect.runFork)
