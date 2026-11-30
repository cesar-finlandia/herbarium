// The deletion dialog: the typed confirmation phrase enables the deletion.
// Drawn from the kit only.
"use client";
import * as React from "react";
import { Field } from "@fp/ui";
import { Message, renderTemplate } from "@fp/ui/craft";
import { STRINGS } from "./ui/strings";
import { DELETE_PHRASE, deletionReady } from "./web-settings-model.js";

export function DeletionDialog(props: {
  typed: string;
  busy: boolean;
  onType: (value: string) => void;
  onConfirm: () => void;
  onClose: () => void;
}): JSX.Element {
  const ready = deletionReady(props.typed);
  return (
    <section aria-label={STRINGS.settingsDelete}>
      <Message kind="callout" tone="warning" title={STRINGS.settingsDelete}>
        <p>{STRINGS.settingsRetention}</p>
      </Message>
      <p>{renderTemplate(STRINGS.settingsDeleteBody, { phrase: DELETE_PHRASE })}</p>
      <Field label={STRINGS.settingsDelete} htmlFor="settings-delete-phrase">
        <input
          id="settings-delete-phrase"
          type="text"
          autoComplete="off"
          value={props.typed}
          onChange={(event) => props.onType(event.target.value)}
        />
      </Field>
      <button
        type="button"
        disabled={!ready || props.busy}
        onClick={() => props.onConfirm()}
      >
        {STRINGS.settingsDeleteConfirm}
      </button>
      <button type="button" onClick={() => props.onClose()}>
        {STRINGS.settingsDeleteCancel}
      </button>
    </section>
  );
}
