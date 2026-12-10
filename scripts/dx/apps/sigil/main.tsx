import { Effect, Layer } from "effect"
import { render } from "sigil/dom"
import { History, Router, RouterView } from "sigil/router"
import { rootRoute } from "./routes.tsx"

const App = Layer.effectDiscard(
  Effect.gen(function* () {
    const router = Router.make({ root: rootRoute, history: History.browser() })
    yield* Effect.addFinalizer(() => Effect.sync(() => router.dispose()))
    yield* render(
      <RouterView router={router} />,
      document.getElementById("app")!,
    )
  }),
)

Layer.launch(App).pipe(Effect.runFork)
