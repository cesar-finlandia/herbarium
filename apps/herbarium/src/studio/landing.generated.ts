// @studio-managed v1 sha256:015c4bcd334106d74599b09b42508c66932489296bb8d1161609bda5b3007ec3
import type { LandingDoc } from "@fp/sections";
export const LANDING_DOC: LandingDoc = {
  "version": 1,
  "sections": [
    {
      "id": "hero",
      "type": "hero",
      "props": {
        "headline": "Photograph a plant. See its name.",
        "sub": "Herbarium names a plant from one photo and shows the evidence: where the answer was read, how sure the app is, and the plant's details below.",
        "primaryCta": {
          "label": "Open the app",
          "href": "/login"
        },
        "imageSlot": "hero",
        "variant": "centered",
        "proof": "Free to sign up. Try it with four sample photos.",
        "imageAlt": "Dew-covered fern frond unfurling on a mossy forest floor at dawn beside an orange surveyor flag"
      }
    },
    {
      "id": "reasons",
      "type": "featureGrid",
      "props": {
        "title": "A name you can check",
        "items": [
          {
            "title": "The name comes first",
            "body": "Take or choose a photo and the name appears large, with the family, how long it took and where it ran."
          },
          {
            "title": "On your device or in the cloud",
            "body": "Where Chrome has Gemini Nano, the photo is read on your device. Otherwise Gemini in the cloud reads it. Each answer says which."
          },
          {
            "title": "Compared with real photographs",
            "body": "Before a name is shown, your photo is set beside catalog photographs of the candidates. A close match is marked Possibly, and a plant the catalog lacks is reported as not recognized."
          },
          {
            "title": "Details that work offline",
            "body": "The text of about 5,200 plants is kept on your device after the first visit, so a plant card opens without a signal."
          }
        ]
      }
    },
    {
      "id": "how",
      "type": "howItWorks",
      "props": {
        "title": "From photo to plant card in three steps",
        "steps": [
          {
            "title": "Photograph it",
            "body": "Take a photo of a leaf, a flower or a cone, or choose one. Or press Upload Sample to try the app."
          },
          {
            "title": "Read the name",
            "body": "See the name, the family, how sure the app is and the other plants it weighed."
          },
          {
            "title": "Read about it",
            "body": "Open the card for photographs with credits, a description and links to Wikipedia."
          }
        ]
      }
    },
    {
      "id": "cta-steps",
      "type": "cta",
      "props": {
        "headline": "Try it with a sample photo",
        "body": "Open the app, press Upload Sample and watch a name appear.",
        "button": {
          "label": "Open the app",
          "href": "/login"
        }
      }
    },
    {
      "id": "feature-plate",
      "type": "splitFeature",
      "props": {
        "title": "Honest when it is not sure",
        "body": "Herbarium shows what it knows and what it does not. It never invents a name for a plant outside its catalog.",
        "bullets": [
          "A close match is marked Possibly, with the other plants it weighed",
          "A plant outside the catalog is reported as not recognized, with the size of the database",
          "The catalog holds about 5,200 plants of Finland and the United States and keeps growing"
        ],
        "imageSlot": "screen-1",
        "imageSide": "left",
        "imageAlt": "The Identify screen naming a Christmas rose, with its family, the time it took and how sure the app is"
      }
    },
    {
      "id": "cta-plate",
      "type": "cta",
      "props": {
        "headline": "Know what you are looking at",
        "body": "Photograph a plant and read its card.",
        "button": {
          "label": "Open the app",
          "href": "/login"
        }
      }
    },
    {
      "id": "screens",
      "type": "productScreens",
      "props": {
        "title": "The app, screen by screen",
        "sub": "Screens from the running app.",
        "screens": [
          {
            "label": "Identify",
            "caption": "The name first, then where it was read and how sure the app is.",
            "imageSlot": "screen-1"
          },
          {
            "label": "Plant card",
            "caption": "Photographs with credits, a description, quick facts and links to Wikipedia.",
            "imageSlot": "screen-2"
          },
          {
            "label": "Flora",
            "caption": "Search the catalog by common or scientific name.",
            "imageSlot": "screen-3"
          }
        ]
      }
    },
    {
      "id": "grid",
      "type": "featureGrid",
      "props": {
        "title": "Three screens, nothing else",
        "items": [
          {
            "title": "Identify",
            "body": "Take or choose a photo, or press Upload Sample. The name appears first.",
            "href": "/dashboard"
          },
          {
            "title": "My finds",
            "body": "The plants you identified, kept on your device.",
            "href": "/dashboard/finds"
          },
          {
            "title": "Flora",
            "body": "Search about 5,200 plants and open any plant card.",
            "href": "/dashboard/flora"
          },
          {
            "title": "Plant cards",
            "body": "Photographs with credit, a description, quick facts and links, with the text available offline.",
            "href": "/dashboard/flora"
          }
        ]
      }
    },
    {
      "id": "video",
      "type": "videoEmbed",
      "props": {
        "title": "See Herbarium name a plant",
        "caption": "The walkthrough shows a photo named on the device, a look-alike compared in the cloud, and a plant card opened offline.",
        "posterSlot": "screen-1",
        "pendingLabel": "Video coming soon"
      }
    },
    {
      "id": "questions",
      "type": "faq",
      "props": {
        "title": "Questions before you sign up",
        "items": [
          {
            "q": "Do I need an account?",
            "a": "Yes. Sign up with your email address and a confirmation code is mailed to you. Signing up is free."
          },
          {
            "q": "Does it work without a connection?",
            "a": "The text of every plant card is kept on your device after the first visit, so cards open offline. Naming a photo needs Chrome with Gemini Nano on the device, or a connection to the cloud model."
          },
          {
            "q": "Where does my photo go?",
            "a": "On a device with Gemini Nano the photo is read on the device. When the cloud model is used, the photo is sent to Gemini through Firebase AI Logic for that answer. The app keeps your photos on your device only."
          },
          {
            "q": "Which plants does it cover?",
            "a": "About 5,200 plants: the most recorded plants of Finland and about 5,000 plants of the United States. A plant outside the catalog is reported as not recognized."
          },
          {
            "q": "How sure is the answer?",
            "a": "The app compares your photo with catalog photographs and says how sure it is. One photo cannot always tell look-alike plants apart, so it shows the other plants it weighed."
          },
          {
            "q": "Does it tell me what is safe to eat or touch?",
            "a": "No. Herbarium never advises eating or touching a plant."
          },
          {
            "q": "What does it cost?",
            "a": "Signing up is free."
          }
        ]
      }
    },
    {
      "id": "start",
      "type": "cta",
      "props": {
        "headline": "Name your next plant",
        "body": "Open the app and photograph a plant.",
        "button": {
          "label": "Open the app",
          "href": "/login"
        }
      }
    }
  ],
  "nav": [
    {
      "label": "How it works",
      "href": "/#how"
    },
    {
      "label": "Questions",
      "href": "/#questions"
    },
    {
      "label": "Log in",
      "href": "/login"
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
