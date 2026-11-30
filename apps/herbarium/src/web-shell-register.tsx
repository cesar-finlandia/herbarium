// The shell registration: registers the offline shell worker once the pages
// run, so the readiness screen sees a controller and results pages open with
// no connection (F-43-47). Drawn from the kit only; renders nothing.
"use client";
import * as React from "react";

export function ShellRegister(): null {
  React.useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    void navigator.serviceWorker.register("/sw.js").catch(() => undefined);
  }, []);
  return null;
}
