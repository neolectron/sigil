import { Effect, Layer } from "effect"
import { render } from "sigil/dom"
import { History, Link, Outlet, Route, Router, RouterView } from "sigil/router"
import { NotePage } from "./NotePage.tsx"
import { indexRoute, noteRoute, rootRoute } from "./routes.tsx"

const App = Layer.effectDiscard(
  Effect.gen(function* () {
    const router = yield* Router.make({
      root: rootRoute,
      history: History.browser(),
      pages: [
        Route.page(rootRoute, () => (
          <main>
            <Link to={noteRoute} params={{ id: 1 }}>
              Note 1
            </Link>
            <Outlet />
          </main>
        )),
        Route.page(indexRoute, () => <p>Home</p>),
        Route.page(noteRoute, NotePage),
      ],
    })
    yield* render(
      <RouterView router={router} />,
      document.getElementById("app")!,
    )
  }),
)

Layer.launch(App).pipe(Effect.runFork)
