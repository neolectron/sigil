import { Effect, Layer } from "effect"
import { render } from "sigil/dom"
import { History, Router, RouterView } from "sigil/router"
import { Notes } from "./Notes.ts"
import { pages, rootRoute } from "./routes.tsx"
import { Session } from "./Session.ts"

/**
 * The only wiring: the app's services are one Layer. Loaders, beforeLoad,
 * actions and machine effects all run with these services, and closing the
 * Layer's scope disposes the UI and interrupts every fiber it started.
 */
const App = Layer.effectDiscard(
  Effect.gen(function* () {
    const history = History.browser()
    const router = yield* Router.make({ root: rootRoute, history, pages })
    yield* render(
      <RouterView router={router} />,
      document.getElementById("app")!,
    )
  }),
).pipe(Layer.provide([Notes.layer, Session.layer]))

Layer.launch(App).pipe(Effect.runFork)
