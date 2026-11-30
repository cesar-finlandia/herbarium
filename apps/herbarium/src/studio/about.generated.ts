// @studio-managed v1 sha256:ec6e78819113e5dec8830fbe22ba0ab1eddef9d5e12c7762f0005cd192000b8f
import type { LandingDoc } from "@fp/sections";
export const ABOUT_DOC: LandingDoc = {
  "version": 1,
  "sections": [
    {
      "id": "about-1",
      "type": "textBlock",
      "props": {
        "title": "About Herbarium",
        "paragraphs": [
          "Herbarium: name a plant from one photo",
          "Herbarium names a plant from a photograph. A model reads the photo on your device when Chrome has Gemini Nano, or in the cloud through Firebase AI Logic, and the app compares the candidates with the photographs of its catalog of about 5,200 plants before it shows a name. A plant outside the catalog is reported as not recognized."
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
