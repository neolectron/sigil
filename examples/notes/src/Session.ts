import { Context, Effect, Layer, Option } from "effect"
import { signal } from "sigil/signal"

/** Who is signed in. A signal inside a service: the UI reads it, Effects read it too. */
export class Session extends Context.Service<
  Session,
  {
    readonly user: () => Option.Option<string>
    readonly signIn: (name: string) => Effect.Effect<void>
    readonly signOut: Effect.Effect<void>
  }
>()("sigil-notes/Session") {
  static readonly layer = Layer.sync(Session, () => {
    const user = signal<Option.Option<string>>(Option.none())
    return Session.of({
      user,
      signIn: (name) => Effect.sync(() => user.set(Option.some(name))),
      signOut: Effect.sync(() => user.set(Option.none())),
    })
  })
}
