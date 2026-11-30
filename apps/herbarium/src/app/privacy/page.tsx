// @studio-managed v1 sha256:b84319b47c7188bcc6f24ac87f6e185333494fecec88155a3ed0f472d4a0c6f3
import { LEGAL_PRIVACY_DOC } from "@/studio/legal-privacy.generated";
import type { JSX } from "react";
import { StudioPage } from "@/components/studio-page";

// Studio-managed page (DPS-ROUTES WU-3). the landing plan wires the real
// StudioPage component; this template only carries the doc reference.
export const dynamic = "force-static";

export default function PrivacyPage(): JSX.Element {
  return <StudioPage doc={LEGAL_PRIVACY_DOC} />;
}
