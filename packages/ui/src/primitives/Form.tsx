"use client";
import * as React from "react";

type FormProps = {
  onSubmit: (e: React.FormEvent) => void;
  children: React.ReactNode;
  id?: string;
};

export function Form(props: FormProps): JSX.Element {
  return (
    <form
      id={props.id}
      onSubmit={props.onSubmit}
      noValidate
      style={{ display: "flex", flexDirection: "column", gap: "16px", overflowWrap: "anywhere", maxWidth: "100%" }}
    >
      {props.children}
    </form>
  );
}
