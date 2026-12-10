import { Effect, Layer } from "effect"
import { KeyValueStore } from "effect/persistence"
import { render } from "sigil/dom"
import { History, Route, Router, RouterView } from "sigil/router"
import { rootRoute, todosRoute } from "./routes.ts"
import { TodoPage } from "./TodoPage.ts"
import { Todos } from "./Todos.ts"

const App = Layer.effectDiscard(
  Effect.gen(function* () {
    const router = yield* Router.make({
      root: rootRoute,
      history: History.browser(),
      pages: [Route.page(todosRoute, TodoPage)],
    })
    yield* render(RouterView({ router }), document.getElementById("app")!)
  }),
).pipe(
  Layer.provide(Todos.layer),
  Layer.provide(KeyValueStore.layerStorage(() => localStorage)),
)

Layer.launch(App).pipe(Effect.runFork)
