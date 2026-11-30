// @studio-managed v1 sha256:1db1544e41b4b7b722e83795f0d6f881894364e8603abf8c35a349a39c90aeed
import { LEGAL_TERMS_DOC } from "@/studio/legal-terms.generated";
import type { JSX } from "react";
import { StudioPage } from "@/components/studio-page";

// Studio-managed page (DPS-ROUTES WU-3). the landing plan wires the real
// StudioPage component; this template only carries the doc reference.
export const dynamic = "force-static";

export default function TermsPage(): JSX.Element {
  return <StudioPage doc={LEGAL_TERMS_DOC} />;
}
