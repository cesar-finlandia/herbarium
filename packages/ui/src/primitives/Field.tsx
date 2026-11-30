"use client";
import * as React from "react";
import { Label } from "./Label.js";

type FieldProps = {
  label: string;
  htmlFor: string;
  error?: string | undefined;
  hint?: string | undefined;
  required?: boolean | undefined;
  children: React.ReactNode;
};

export function Field(props: FieldProps): JSX.Element {
  const hintId = props.hint ? `${props.htmlFor}-hint` : undefined;
  const errorId = props.error ? `${props.htmlFor}-error` : undefined;
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "4px",
        overflowWrap: "anywhere",
        maxWidth: "100%",
      }}
    >
      <Label htmlFor={props.htmlFor} {...(props.required !== undefined ? { required: props.required } : {})}>
        {props.label}
      </Label>
      {props.children}
      {props.hint ? (
        <p
          id={hintId}
          style={{ fontSize: "12px", color: "var(--color-fg, #1c1a17)", opacity: 0.7, margin: 0, overflowWrap: "anywhere", maxWidth: "100%", wordBreak: "break-word" }}
        >
          {props.hint}
        </p>
      ) : null}
      {props.error ? (
        <p
          role="alert"
          id={errorId}
          style={{ fontSize: "12px", color: "var(--color-danger, #b33835)", margin: 0, overflowWrap: "anywhere", maxWidth: "100%", wordBreak: "break-word" }}
        >
          {props.error}
        </p>
      ) : null}
    </div>
  );
}
