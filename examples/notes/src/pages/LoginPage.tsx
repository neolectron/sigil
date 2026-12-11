import { Effect } from "effect"
import { type Route, Router } from "sigil/router"
import { action, signal } from "sigil/signal"
import { Session } from "../Session.ts"
import { loginRoute } from "../routes.tsx"
import { styles } from "../styles.ts"

export default Effect.fnUntraced(function* (
  match: Route.MatchHandle<typeof loginRoute>,
) {
  const router = yield* Router
  const name = signal("ada")
  const signIn = yield* action(() =>
    Effect.gen(function* () {
      const session = yield* Session
      yield* session.signIn(name.peek())
      yield* router.navigate(match.search().redirect ?? "/", { replace: true })
    }),
  )
  return (
    <section>
      <h1>Sign in</h1>
      <input
        class={styles.input}
        value={name}
        onInput={(event) => name.set((event.target as HTMLInputElement).value)}
      />
      <button class={styles.button} onClick={() => signIn.run()}>
        Sign in
      </button>
    </section>
  )
})
