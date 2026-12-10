import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Dialog, DialogDismissReason } from "effect/ui/kit"
import { GetNote } from "./GetNote.ts"

const NotePageMessage = UiSchema.TaggedEnum({
  ClickedCounter: {},
  RequestedOpenDialog: {},
  RequestedCloseDialog: { reason: DialogDismissReason },
})

export const NotePage = Html.component({
  name: "NotePage",
  props: Schema.Struct({ id: Schema.Number }),
  model: Schema.Struct({ count: Schema.Number, open: Schema.Boolean }),
  message: NotePageMessage,
  queries: {
    note: { query: GetNote, args: ({ props }) => ({ id: props.id }) },
  },
})
  .make({
    init: () => ({ count: 0, open: false }),
    update: {
      ClickedCounter: ($) => $.evolve({ count: (n) => n + 1 }),
      RequestedOpenDialog: ($) => $.evolve({ open: true }),
      RequestedCloseDialog: ($) => $.evolve({ open: false }),
    },
    view: (h, model) =>
      AsyncResult.match(h.queries.note, {
        onInitial: () => h.p("Loading…"),
        onFailure: () => h.p("Failed"),
        onSuccess: ({ value: note }) =>
          h.section(
            h.h1.attr("id", "title").children(note.title),
            h.button
              .attr("id", "inc")
              .on("click", NotePageMessage.ClickedCounter())
              .children("clicked ", String(model.count)),
            h.p.attr("id", "marker").children("version 1"),
            Dialog(h, {
              props: { open: model.open },
              onEmit: {
                RequestedOpen: () => NotePageMessage.RequestedOpenDialog(),
                RequestedClose: ({ reason }) =>
                  NotePageMessage.RequestedCloseDialog({ reason }),
                Settled: () => undefined,
              },
              view: (dialog) =>
                h.div(
                  dialog.trigger(h.button).children("Open"),
                  dialog
                    .portal(h.div)
                    ?.children(
                      dialog
                        .popup(h.div)
                        .children(
                          dialog.title(h.h2).children(note.title),
                          dialog.close(h.button).children("Close"),
                        ),
                    ),
                ),
            }),
          ),
      }),
  })
  .pipe(Component.provide(GetNote.layer))
