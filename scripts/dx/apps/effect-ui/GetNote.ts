import { Effect, Schema } from "effect"
import { Query } from "effect/ui"

export class GetNote extends Query.Service<GetNote>()("dx/GetNote", {
  args: { id: Schema.Number },
  success: Schema.Struct({ id: Schema.Number, title: Schema.String }),
  staleTime: "30 seconds",
}) {
  static readonly layer = this.toLayer(
    Effect.succeed(({ id }) =>
      Effect.succeed({ id, title: `Note ${id}` }).pipe(
        Effect.delay("50 millis"),
      ),
    ),
  )
}
