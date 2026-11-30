// @studio-managed v1 sha256:ce116bef80961879f3f313753bc01a2be91161efbeb8e6d1ea6f65f4ba364764
import type { LandingDoc } from "@fp/sections";

export const LEGAL_TERMS_DOC: LandingDoc = {
  "version": 1,
  "sections": [
    {
      "id": "terms-1",
      "type": "textBlock",
      "props": {
        "title": "Terms of Herbarium",
        "paragraphs": [
          "Herbarium (herbarium.example) offers longevity tools, games and articles for information only; nothing here is medical advice.",
          "Use the site as-is. Your own scores and preferences stay in your browser and can be cleared at any time.",
          "Contact: {{contactEmail}}."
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
