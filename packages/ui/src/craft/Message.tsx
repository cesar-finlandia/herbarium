// The total message set: banner, callout and toast in five tones.
// Binds product-ui.spec.md section 6 (messages).
import * as React from "react";

export type MessageKind = "banner" | "callout" | "toast";
export type MessageTone = "info" | "success" | "warning" | "danger" | "degraded";

export interface MessageProps {
  kind: MessageKind;
  tone: MessageTone;
  title: string;
  children?: React.ReactNode;
  onDismiss?: () => void;
  dismissLabel?: string;
}

export function Message(props: MessageProps): JSX.Element {
  const { kind, tone, title, children, onDismiss, dismissLabel = "Dismiss" } = props;
  const alert = tone === "danger" || tone === "warning";
  return (
    <div
      role={alert ? "alert" : "status"}
      aria-live={kind === "toast" ? "polite" : undefined}
      data-message={kind}
      data-tone={tone}
    >
      <strong>{title}</strong>
      {children}
      {onDismiss === undefined ? null : (
        <button type="button" aria-label={dismissLabel} onClick={onDismiss}>
          {dismissLabel}
        </button>
      )}
    </div>
  );
}
