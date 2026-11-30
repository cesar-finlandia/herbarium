// The shared permission-state screen (DP-ANDROID-NATIVE WU-ANDROID-NATIVE-LAST).
//
// One screen for refused and blocked permissions: a refusal leaves the app
// usable, with a literal explanation. A blocked permission cannot be asked for
// again and names the system settings as the only way back.
"use client";
import * as React from "react";

/** Shown for a blocked permission, after the refused line. */
export const PERMISSION_BLOCKED_LINE = "The app cannot ask again on its own.";

export function PermissionState(props: {
  /** What does not work, for example `Photographs cannot be taken`. */
  what: string;
  blocked?: boolean;
  children?: React.ReactNode;
}): React.JSX.Element {
  return (
    <section>
      <p>{`${props.what}. Turn it on in the system settings of this app.`}</p>
      {props.blocked === true ? <p>{PERMISSION_BLOCKED_LINE}</p> : null}
      {props.children ?? null}
    </section>
  );
}
