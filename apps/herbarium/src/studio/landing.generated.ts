// @studio-managed v1 sha256:b45b5430835bdc3949b2d0e80c9cdf5215ce020906112e2fc7d3ad948ee54685
import type { LandingDoc } from "@fp/sections";

export const LANDING_DOC: LandingDoc = {
  "version": 1,
  "sections": [
    {
      "id": "hero",
      "type": "hero",
      "props": {
        "headline": "Photograph the plant. The app reads its traits and proves the match.",
        "sub": "For botanists out of signal range: see which traits match a published key, and keep that evidence with every record.",
        "primaryCta": {
          "label": "Open the dashboard",
          "href": "/login"
        },
        "imageSlot": "hero",
        "variant": "centered",
        "proof": "Free to sign up. You make the final call on every name.",
        "imageAlt": "Dew-covered fern frond unfurling on a mossy forest floor at dawn beside an orange surveyor flag"
      }
    },
    {
      "id": "reasons",
      "type": "featureGrid",
      "props": {
        "title": "A name is only as good as the traits behind it",
        "items": [
          {
            "title": "Made for places with no signal",
            "body": "Photograph plants, check them against your keys and confirm records offline. If your browser has a built-in AI model, it reads the photo on your device too."
          },
          {
            "title": "You can check the answer",
            "body": "Each candidate shows how many traits of the key agree, such as 7 of 8, and a trait you have not seen yet. No unexplained match score."
          },
          {
            "title": "You decide when the cloud helps",
            "body": "By default the cloud is asked only when more than one species still fits. You can change that, or keep everything on the device. Each record shows where it was read."
          },
          {
            "title": "Sensitive plants stay protected",
            "body": "Mark a specimen sensitive and its photos are never sent to the cloud. Its exact spot is never saved, only a wide area around it."
          }
        ]
      }
    },
    {
      "id": "how",
      "type": "howItWorks",
      "props": {
        "title": "From photo to confirmed record in three steps",
        "steps": [
          {
            "title": "Photograph it",
            "body": "Take photos of the leaf, the flower or another part, and tag which part each one shows."
          },
          {
            "title": "Check the traits",
            "body": "See which species in your key still fit, how many traits agree for each, and what you have not seen yet."
          },
          {
            "title": "Make the call",
            "body": "Compare candidates side by side, then confirm a name or reject it with a note. Nothing is confirmed for you."
          }
        ]
      }
    },
    {
      "id": "cta-steps",
      "type": "cta",
      "props": {
        "headline": "Start with one plant",
        "body": "Add a published key, photograph a plant and check it trait by trait.",
        "button": {
          "label": "Open the dashboard",
          "href": "/login"
        }
      }
    },
    {
      "id": "feature-plate",
      "type": "splitFeature",
      "props": {
        "title": "When two species look alike, compare them",
        "body": "Herbarium puts two candidates side by side with your photo, highlights a trait that differs and names the key section behind it. You make the call.",
        "bullets": [
          "A tie stays marked as a tie until it is settled",
          "A cloud answer must cite at least two sections of the key",
          "Sensitive specimens are never sent for a cloud answer"
        ],
        "imageSlot": "screen-2",
        "imageSide": "left",
        "imageAlt": "A tied record in Herbarium, listing the traits read from the leaf"
      }
    },
    {
      "id": "cta-plate",
      "type": "cta",
      "props": {
        "headline": "Stop guessing between lookalikes",
        "body": "Compare them trait by trait, with the published key behind every difference.",
        "button": {
          "label": "Open the dashboard",
          "href": "/login"
        }
      }
    },
    {
      "id": "screens",
      "type": "productScreens",
      "props": {
        "title": "Your evidence stays with the record",
        "sub": "Screens from the running app.",
        "screens": [
          {
            "label": "Home",
            "caption": "Your outing's progress, what is ready for the field and your latest records.",
            "imageSlot": "screen-1"
          },
          {
            "label": "A tie",
            "caption": "More than one species still fits, so the record stays open with the traits that were read.",
            "imageSlot": "screen-2"
          }
        ]
      }
    },
    {
      "id": "grid",
      "type": "featureGrid",
      "props": {
        "title": "Everything for an outing",
        "items": [
          {
            "title": "Records",
            "body": "Every specimen with its traits and status. Export a day as a record pack or a Darwin Core file.",
            "href": "/dashboard/records"
          },
          {
            "title": "Flora",
            "body": "Browse the species in your keys by family and genus. Each key keeps its source, licence and credits.",
            "href": "/dashboard/flora"
          },
          {
            "title": "Map",
            "body": "See your records on a map, coloured by status. Sensitive ones appear only as a wide area.",
            "href": "/dashboard/map"
          },
          {
            "title": "Sync",
            "body": "Send your records to your account and open them on another device. Your photos are not uploaded by sync.",
            "href": "/dashboard/records"
          },
          {
            "title": "Outing sheet",
            "body": "List the families or species you are looking for and watch them tick off as you confirm records.",
            "href": "/dashboard/outing"
          },
          {
            "title": "Ready for the field",
            "body": "Before you lose signal, see whether the app, the model, your keys and your sync are ready.",
            "href": "/dashboard/ready"
          }
        ]
      }
    },
    {
      "id": "video",
      "type": "videoEmbed",
      "props": {
        "title": "See Herbarium on an outing",
        "caption": "The walkthrough will show a plant read with the network off, a tie being settled and the day on the map.",
        "posterSlot": "screen-1",
        "pendingLabel": "Marketing video coming soon"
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
            "a": "Yes. Sign up with your email address and we mail you a link. Your account starts empty and holds only what you add."
          },
          {
            "q": "Does it work with no signal?",
            "a": "Once the app is saved on your device, you can photograph, check traits against your keys and confirm records offline. Sync and cloud answers need a connection."
          },
          {
            "q": "Can it read photos offline in any browser?",
            "a": "No. That needs a browser with a built-in AI model, and Ready for the field tells you whether yours has one. Without it, you can choose to read photos in the cloud when you are online. Sensitive photos are never sent."
          },
          {
            "q": "Which plants does it cover?",
            "a": "Only the ones in the keys you add. Herbarium starts with no species. Import a published key you are allowed to use, with its source, licence and credits."
          },
          {
            "q": "Does it tell me what is safe to eat or touch?",
            "a": "No. Herbarium never advises eating or touching a plant. It records the evidence for a name."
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
        "headline": "Keep the evidence with your next find",
        "body": "Sign up with your email address, add a key and photograph your first plant.",
        "button": {
          "label": "Open the dashboard",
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
