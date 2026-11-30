// @studio-managed v1 sha256:0b61765d9850d75a470be472aacf6ae04aa2796476576d6e610a8eb2c38b2c1c
import { ABOUT_DOC } from "@/studio/about.generated";
import type { JSX } from "react";
import { StudioPage } from "@/components/studio-page";

// Studio-managed page (DPS-ROUTES WU-3). the landing plan wires the real
// StudioPage component; this template only carries the doc reference.
export const dynamic = "force-static";

export default function AboutPage(): JSX.Element {
  return <StudioPage doc={ABOUT_DOC} />;
}
