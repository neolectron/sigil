import { Effect, Layer } from "effect"
import { KeyValueStore } from "effect/persistence"
import { render } from "sigil/dom"
import { History, Router, RouterView } from "sigil/router"
import { rootRoute } from "./routes.ts"
import "./styles.css"
import { Todos } from "./Todos.ts"

const App = Layer.effectDiscard(
  Effect.gen(function* () {
    const services = yield* Effect.context<Todos>()
    const router = Router.make({
      root: rootRoute,
      history: History.browser(),
      services,
    })
    yield* Effect.addFinalizer(() => Effect.sync(() => router.dispose()))
    yield* render(RouterView({ router }), document.getElementById("app")!)
  }),
).pipe(
  Layer.provide(Todos.layer),
  Layer.provide(KeyValueStore.layerStorage(() => localStorage)),
)

Layer.launch(App).pipe(Effect.runFork)
