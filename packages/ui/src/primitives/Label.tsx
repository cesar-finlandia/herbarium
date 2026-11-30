"use client";
import * as React from "react";

type LabelProps = {
  htmlFor: string;
  children: React.ReactNode;
  required?: boolean;
};

export function Label(props: LabelProps): JSX.Element {
  return (
    <label
      htmlFor={props.htmlFor}
      style={{
        display: "inline-block",
        fontSize: "14px",
        fontWeight: 500,
        color: "var(--color-fg, #1c1a17)",
        overflowWrap: "anywhere",
        maxWidth: "100%",
        wordBreak: "break-word",
      }}
    >
      {props.children}
      {props.required ? <span aria-hidden="true" style={{ color: "var(--color-danger, #b33835)", marginLeft: "4px" }}>*</span> : null}
    </label>
  );
}
