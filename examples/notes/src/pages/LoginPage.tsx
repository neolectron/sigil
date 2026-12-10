import { Effect } from "effect"
import { useMatch, useRouter } from "sigil/router"
import { action, signal } from "sigil/signal"
import { Session } from "../Session.ts"
import { loginRoute } from "../routes.tsx"

export default function LoginPage() {
  const match = useMatch(loginRoute)
  const router = useRouter()
  const name = signal("ada")
  const signIn = action(() =>
    Effect.gen(function* () {
      const session = yield* Session
      yield* session.signIn(name.peek())
      router.navigate(match.search().redirect ?? "/", { replace: true })
    }),
  )
  return (
    <section>
      <h1>Sign in</h1>
      <input
        value={name}
        onInput={(event) => name.set((event.target as HTMLInputElement).value)}
      />
      <button onClick={() => signIn.run()}>Sign in</button>
    </section>
  )
}
