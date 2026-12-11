import { Effect } from "effect"
import { type Route, Router } from "sigil/router"
import { action } from "sigil/signal"
import { Session } from "../Session.ts"
import { adminRoute } from "../routes.tsx"
import { styles } from "../styles.ts"

export default Effect.fnUntraced(function* (
  match: Route.MatchHandle<typeof adminRoute>,
) {
  const router = yield* Router
  const signOut = yield* action(() =>
    Effect.gen(function* () {
      yield* (yield* Session).signOut
      yield* router.invalidate
    }),
  )
  return (
    <section>
      <h1>Admin</h1>
      <p>
        {() =>
          `Signed in as ${match.context().user}. The user came from beforeLoad's context.`
        }
      </p>
      <button class={styles.button} onClick={() => signOut.run()}>
        Sign out
      </button>
    </section>
  )
})
