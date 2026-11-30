// The install prompt: offers the install when the browser fires
// beforeinstallprompt and installs on tap. Drawn from the kit only.
"use client";
import * as React from "react";
import { STRINGS } from "./ui/strings";

interface InstallOffer extends Event {
  prompt: () => Promise<void>;
}

export function InstallPrompt(): JSX.Element | null {
  const [offer, setOffer] = React.useState<InstallOffer | null>(null);
  const [installed, setInstalled] = React.useState(false);
  React.useEffect(() => {
    function onOffer(event: Event): void {
      event.preventDefault();
      setOffer(event as InstallOffer);
    }
    window.addEventListener("beforeinstallprompt", onOffer);
    return () => window.removeEventListener("beforeinstallprompt", onOffer);
  }, []);
  if (offer === null) return null;
  if (installed) return <p>{STRINGS.shellInstalled}</p>;
  return (
    <button
      type="button"
      onClick={() => {
        void offer.prompt().then(() => setInstalled(true));
      }}
    >
      {STRINGS.shellInstall}
    </button>
  );
}
