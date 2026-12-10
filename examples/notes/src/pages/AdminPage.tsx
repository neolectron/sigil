import { Effect } from "effect"
import { useMatch, useRouter } from "sigil/router"
import { action } from "sigil/signal"
import { Session } from "../Session.ts"
import { adminRoute } from "../routes.tsx"
import { styles } from "../styles.ts"

export default function AdminPage() {
  const match = useMatch(adminRoute)
  const router = useRouter()
  const signOut = action(() =>
    Effect.gen(function* () {
      yield* (yield* Session).signOut
      router.invalidate()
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
}
