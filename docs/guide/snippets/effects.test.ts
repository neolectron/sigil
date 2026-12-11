import { it } from "@effect/vitest"
import { Cause, Context, Effect, Layer } from "effect"
import { AsyncResult } from "effect/reactivity"
import { expect } from "vitest"
import { ErrorBoundary, component, h, provideService, render } from "sigil/dom"
import { type Accessor, action, resource, signal } from "sigil/signal"

class Greeter extends Context.Service<
  Greeter,
  { readonly greet: (name: string) => Effect.Effect<string> }
>()("docs/Greeter") {
  static readonly layer = Layer.succeed(Greeter, {
    greet: (name) => Effect.succeed(`hello ${name}`).pipe(Effect.delay(10)),
  })
}

const Greeting = component((props: { readonly name: Accessor<string> }) =>
  Effect.gen(function* () {
    const greeter = yield* Greeter
    const greeting = yield* resource(props.name, greeter.greet)
    const save = yield* action((name: string) => greeter.greet(`${name}!`))
    yield* Effect.forkScoped(Effect.logInfo("Greeting mounted"))
    return h.div(
      h.p(() => AsyncResult.getOrElse(greeting(), () => "loading…")),
      h.button({ onClick: () => save.run("grace") }, () =>
        save.pending()
          ? "saving…"
          : AsyncResult.getOrElse(save.result(), () => "save"),
      ),
    )
  }),
)

it.live(
  "resources, actions and scoped fibers run with the app's services",
  () =>
    Effect.gen(function* () {
      const name = signal("ada")
      const container = document.createElement("div")
      yield* render(Greeting({ name }), container)

      expect(container.textContent).toBe("loading…save")
      yield* Effect.sleep(20)
      expect(container.textContent).toBe("hello adasave")

      container.querySelector("button")!.click()
      name.set("linus")
      expect(container.textContent).toBe("hello adasaving…")
      yield* Effect.sleep(20)
      expect(container.textContent).toBe("hello linushello grace!")
    }).pipe(Effect.scoped, Effect.provide(Greeter.layer)),
)

class Theme extends Context.Service<Theme, { readonly name: string }>()(
  "docs/Theme",
) {}

const Badge = component(() =>
  Effect.gen(function* () {
    const theme = yield* Theme
    return h.span(theme.name)
  }),
)

it.live("a view provides a service to the components inside it", () =>
  Effect.gen(function* () {
    const container = document.createElement("div")
    yield* render(
      h.main(provideService(h.div(Badge()), Theme, { name: "dark" })),
      container,
    )
    expect(container.textContent).toBe("dark")
  }).pipe(Effect.scoped),
)

const Broken = component(function Broken() {
  return Effect.die("no data")
})

it.live("a failing body renders the nearest ErrorBoundary", () =>
  Effect.gen(function* () {
    const container = document.createElement("div")
    yield* render(
      provideService(h.div(Broken()), ErrorBoundary, ({ cause, component }) =>
        h.p(`${component} failed: ${Cause.squash(cause)}`),
      ),
      container,
    )
    expect(container.textContent).toBe("Broken failed: no data")
  }).pipe(Effect.scoped),
)
