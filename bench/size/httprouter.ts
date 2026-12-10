import { Effect, Layer } from "effect"
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http"

const App = HttpRouter.use((router) =>
  Effect.all([
    router.add("GET", "/", HttpServerResponse.text("home")),
    router.add(
      "GET",
      "/notes/:id",
      Effect.map(HttpRouter.params, (p) =>
        HttpServerResponse.text(`note ${p["id"]}`),
      ),
    ),
  ]),
)
const program = Effect.gen(function* () {
  const handler = yield* HttpRouter.toHttpEffect(App)
  const response = yield* handler.pipe(
    Effect.provideService(
      HttpServerRequest.HttpServerRequest,
      HttpServerRequest.fromWeb(new Request(location.href)),
    ),
  )
  document.body.textContent = String(response.status)
}).pipe(Effect.scoped)
Effect.runFork(program as Effect.Effect<void>)
void Layer.empty
