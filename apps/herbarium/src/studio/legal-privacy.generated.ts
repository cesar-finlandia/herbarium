// @studio-managed v1 sha256:2ba0b7e600a8785cd49bf0959b0eb92c80daa0a47f14e666e98e3dc24f52bd44
import type { LandingDoc } from "@fp/sections";

export const LEGAL_PRIVACY_DOC: LandingDoc = {
  "version": 1,
  "sections": [
    {
      "id": "privacy-1",
      "type": "textBlock",
      "props": {
        "title": "Privacy at Herbarium",
        "paragraphs": [
          "Herbarium (herbarium.example) is a guest-only site: there are no accounts, and the site itself collects no personal data.",
          "Your scores and preferences are stored only in your own browser (localStorage) and never sent to us.",
          "Hosting logs kept by Cloudflare may record technical request data; see Cloudflare's own privacy policy for details.",
          "Questions about privacy: write to {{contactEmail}}."
        ]
      }
    }
  ],
  "nav": [
    {
      "label": "Tools",
      "href": "/tools"
    },
    {
      "label": "Play",
      "href": "/play"
    }
  ],
  "footer": {
    "columns": [],
    "legalLinks": [
      {
        "label": "Privacy",
        "href": "/privacy"
      },
      {
        "label": "Terms",
        "href": "/terms"
      }
    ]
  }
};
