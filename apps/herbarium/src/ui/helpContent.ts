// Every help string of the product, in one module (feeds the explainer, the help buttons, the tour and the guide page).
// Binds DP-UI §3: the region entries are verbatim; the explainer, tour and guide are built from the plan sentences.
import type {
  ExplainerContent,
  ExplainerLabels,
  GuideSection,
  HelpDoc,
  TourLabels,
  TourStep,
} from "@fp/ui/craft";

export interface HelpContent {
  regions: Record<string, HelpDoc>;
  explainer: ExplainerContent;
  explainerLabels: ExplainerLabels;
  tour: TourStep[];
  tourLabels: TourLabels;
  guide: GuideSection[];
}

export const REGION_HELP: Record<string, HelpDoc> = {
  "home-hero": {"subject":"What is the outing progress?","title":"Outing progress","lead":"How many target species of your outing sheet you have confirmed today.","sections":[{"heading":"Reading it","items":[{"term":"Ring","text":"The share of target species confirmed; it fills as you confirm records."},{"term":"Number","text":"Confirmed targets of the total on the sheet, counted from your records."}]}],"good":"The number rises only when you confirm a record, never from a model's guess.","watch":"With no outing sheet the number counts today's confirmed records instead."},
  "ready-for-field": {"subject":"What does ready for the field mean?","title":"Ready for the field","lead":"Whether the app will work with no signal before you leave.","sections":[{"heading":"Checks","items":[{"term":"Model","text":"The on-device model is downloaded; without it every call goes to the cloud."},{"term":"Key packs","text":"The floras you chose are stored on this device with their photographs."},{"term":"Shell","text":"The app itself is cached so a reload works with no network."},{"term":"Sync","text":"Nothing is waiting to reach your account."}]}],"watch":"A red check names what is missing. Fix it on Wi-Fi: downloads are large."},
  "records-table": {"subject":"What is the records table?","title":"Records table","lead":"Every specimen of this day-log with its evidence, lane and state.","sections":[{"heading":"Columns","items":[{"term":"Evidence","text":"Traits that agree with the key, for example **7 of 8**."},{"term":"Lane","text":"Where the reading was made: on this device or in the cloud."},{"term":"State","text":"Confirmed, awaiting your confirmation, or a tie."}]}],"good":"Confirmed rows carry a name at the lowest rank the evidence supports."},
  "lane-chip": {"subject":"What is the lane badge?","title":"Lane badge","lead":"Which route a reading took: your device or the cloud.","sections":[{"heading":"Shapes","items":[{"term":"Filled dot","text":"Read on this device; the photographs never left it."},{"term":"Ring","text":"Checked in the cloud, because a tie needed a second opinion."}]}],"good":"A sensitive specimen always shows the filled dot.","watch":"The badge tells the truth about the call. It is never changed after the fact."},
  "trait-fit": {"subject":"What does 7 of 8 traits agree mean?","title":"Trait fit","lead":"How many of the key's traits for this species match what the photographs show.","sections":[{"heading":"Reading it","items":[{"term":"Agree","text":"A trait read from your photographs that the key also states for this species."},{"term":"Not seen","text":"A trait the photographs do not show, named on the card."}]}],"watch":"This is a count of evidence, not a probability. Confirm only what you can see."},
  "plate": {"subject":"What is a comparison plate?","title":"Comparison plate","lead":"Two candidate species side by side with your photographs and the one trait that separates them.","sections":[{"heading":"Reading it","items":[{"term":"Ring","text":"Circles the differing trait on each candidate."},{"term":"Citation","text":"The key section that states the trait, quoted under the plate."}]}],"good":"Look at the ringed trait on your own specimen, then confirm one species."},
  "capture-frame-check": {"subject":"What is the frame check?","title":"Frame check","lead":"A quick check of the image before you press the shutter.","sections":[{"heading":"It looks for","items":[{"term":"Blur","text":"Hold still or tap to focus."},{"term":"Dark","text":"Move into light or turn on the flash."},{"term":"Too small","text":"Move closer so the organ fills the frame."}]}],"watch":"The check measures the image only. It does not recognise the plant."},
  "sensitive-lane": {"subject":"What does sensitive mean?","title":"Sensitive specimen","lead":"A specimen you mark as rare or on private land.","sections":[{"heading":"What changes","items":[{"term":"Device only","text":"Its photographs are read on this device and never sent to the cloud."},{"term":"No place","text":"Its coordinates are not stored and it shows on maps at a coarse cell."},{"term":"No escalation","text":"A tie is explained but not sent for a cloud check."}]}],"good":"Mark it before you take the photographs."},
  "circle-validations": {"subject":"What are validations?","title":"Peer validations","lead":"Second human confirmations of your records by members you invited.","sections":[{"heading":"Reading it","items":[{"term":"Suggestion","text":"A member proposes another species with the traits that support it."},{"term":"Validation","text":"A member agrees with your confirmation; it shows as a count and names."}]}],"watch":"Only people you invited see your records. Remove a member at any time."},
  "circle-sharing": {"subject":"What does sharing with the circle do?","title":"Sharing with the circle","lead":"Copies of the day-log's records for the members of its circle.","sections":[{"heading":"What is copied","items":[{"term":"Name","text":"The record name at the lowest rank the evidence supports."},{"term":"Traits","text":"The trait table the identification compared."},{"term":"Lane","text":"Whether the reading was made on this device or in the cloud."},{"term":"Photographs","text":"At most 1280 pixels on the long side, without place or camera data."}]},{"heading":"Sensitive records","items":[{"term":"No photographs","text":"A sensitive record is shared without photographs or place."}]}],"watch":"Stopping the sharing removes the copies. Share again after a licence change to send the new licence."},
  "lanes-hero": {"subject":"What is the on-device share?","title":"On-device share","lead":"The share of your records resolved without the cloud.","sections":[{"heading":"Reading it","items":[{"term":"Ring","text":"Records resolved on this device out of all confirmed records."},{"term":"Cloud calls","text":"Calls bought by a tie, with their cost, counted from your run ledger."}]}],"good":"A high share with few cloud calls means the key and the photographs were enough."},
  "operator-spend": {"subject":"What is today's spend?","title":"Cloud spend","lead":"What the cloud lane has cost across accounts today, against the daily cap.","sections":[{"heading":"Controls","items":[{"term":"Cap","text":"The daily limit per account; a reached cap shows a named state in the app."},{"term":"Pause","text":"Switches the cloud lane off for everyone; records still work on the device."}]}],"watch":"Pausing never deletes a record and never shows a stored answer."},
  "flora-browser": {"subject":"What is the flora browser?","title":"Flora browser","lead":"The species of the key packs you downloaded, by family, genus and species.","sections":[{"heading":"Each row","items":[{"term":"Photographs","text":"Licensed reference photographs, each with its credit line."},{"term":"Status","text":"Shown only where an openly licensed source states it."}]}],"good":"A species with no photograph shows a drawn trait diagram, not another species."},
  "map-pins": {"subject":"What do the pins mean?","title":"Map pins","lead":"Where your records were made, coloured by state.","sections":[{"heading":"States","items":[{"term":"Confirmed","text":"You confirmed the record."},{"term":"Tied","text":"Two species still fit the traits."},{"term":"Coarse","text":"A sensitive record, drawn at a wide cell, never at its true point."}]}],"watch":"With no connection the map shows a plain grid and your downloaded area."},
  "settings-lane": {"subject":"Which lane reads your photographs?","title":"Reading lane","lead":"Which route new readings take: your device, or the cloud when a tie needs a second opinion.","sections":[{"heading":"Controls","items":[{"term":"Lane","text":"Prefer the device, prefer the cloud, or use the cloud only. Sensitive specimens always stay on the device."},{"term":"Daily cap","text":"The most cloud calls this account makes in a day; a reached cap shows a named state."}]}],"good":"A high on-device share with few cloud calls means the key and the photographs were enough."},
  "settings-export": {"subject":"What does the day-log export hold?","title":"Day-log export","lead":"Your day-log in two open formats: the full record pack and Darwin Core for sharing.","sections":[{"heading":"Formats","items":[{"term":"Pack","text":"Every specimen with its photographs, traits, lane and state."},{"term":"Darwin Core","text":"The standard sharing format with the same records."}]}],"good":"Export before you delete the account: the file is yours to keep."},
  "settings-delete": {"subject":"What happens when you delete?","title":"Delete the account","lead":"Records leave this device at once and the cloud after 30 days; typing the phrase confirms.","sections":[{"heading":"What goes","items":[{"term":"Device","text":"Records, photographs and settings are removed here at once."},{"term":"Cloud","text":"The account is removed from the cloud after 30 days."}]}],"watch":"Deletion signs you out. Export the day-log first if you want to keep it."},
  "sync-status": {"subject":"What does sync do?","title":"What does sync do?","lead":"Sync copies your records to your own account and brings in records from your other devices.","sections":[{"heading":"What travels","items":[{"term":"Records","text":"Traits, lanes, names, confirmations and notes."},{"term":"Photographs","text":"They stay on the device that took them."},{"term":"Sensitive records","text":"They travel without photographs and without exact coordinates."}]}],"good":"Press Sync now before you change devices.","watch":"With no connection, records wait on this device."},
};

const EXPLAINER_WHAT =
  "Herbarium reads the traits of a specimen on your device, compares them with the key you chose, and admits a name only when the traits support it.";
const EXPLAINER_WHO =
  "A name is admitted at the lowest rank the evidence supports: species, genus or family.";

const explainer: ExplainerContent = {
  what: EXPLAINER_WHAT,
  who: EXPLAINER_WHO,
  steps: [
    "When two species still fit, you can ask the cloud for a second opinion, unless the specimen is sensitive.",
    "You confirm every record yourself.",
  ],
  reading: EXPLAINER_WHO,
};

const explainerLabels: ExplainerLabels = {
  open: "How the evidence works",
  close: "Close",
  startFirst: "Start with the first task",
  takeTour: "Take the tour",
};

const tour: TourStep[] = [
  { id: "capture", title: "Capture a specimen", text: "Capture a specimen with two or more organs." },
  { id: "evidence", title: "Read the evidence", text: "Read the evidence and the lane badge on each candidate." },
  { id: "confirm", title: "Confirm one record", text: "Confirm one record, or compare two with the plate." },
];

const tourLabels: TourLabels = {
  next: "Next",
  done: "Done",
  skip: "Skip tour",
  counter: "Step {n} of {total}",
};

// The route each result region is read on (DP-UI §3.6A and §3.11); the guide section links there.
const REGION_ROUTES: Record<string, { href: string; page: string }> = {
  "home-hero": { href: "/dashboard", page: "Home" },
  "ready-for-field": { href: "/dashboard", page: "Home" },
  "records-table": { href: "/dashboard/records", page: "Records" },
  "sync-status": { href: "/dashboard/records", page: "Records" },
  "lane-chip": { href: "/dashboard", page: "Home" },
  "trait-fit": { href: "/dashboard/capture", page: "Capture" },
  "plate": { href: "/dashboard/records", page: "Records" },
  "capture-frame-check": { href: "/dashboard/capture", page: "Capture" },
  "sensitive-lane": { href: "/dashboard/capture", page: "Capture" },
  "circle-validations": { href: "/dashboard/circle", page: "Circle" },
  "lanes-hero": { href: "/dashboard/lanes", page: "Lanes" },
  "operator-spend": { href: "/dashboard/operator", page: "Operator" },
  "flora-browser": { href: "/dashboard/flora", page: "Flora" },
  "map-pins": { href: "/dashboard/map", page: "Map" },
  "settings-lane": { href: "/dashboard/settings", page: "Settings" },
  "settings-export": { href: "/dashboard/settings", page: "Settings" },
  "settings-delete": { href: "/dashboard/settings", page: "Settings" },
};

function sectionOf(regionId: string, doc: HelpDoc): GuideSection {
  const route = REGION_ROUTES[regionId] ?? { href: "/dashboard", page: "Home" };
  const steps: string[] = [];
  for (const section of doc.sections ?? []) {
    for (const item of section.items) {
      steps.push(item.term === undefined ? item.text : `${item.term}: ${item.text}`);
    }
  }
  return {
    id: regionId,
    goal: doc.title,
    steps,
    result: doc.good ?? doc.watch ?? doc.lead,
    href: route.href,
    linkLabel: `Open ${route.page}`,
  };
}

const guide: GuideSection[] = Object.entries(REGION_HELP).map(([regionId, doc]) =>
  sectionOf(regionId, doc),
);

export const helpContent: HelpContent = {
  regions: REGION_HELP,
  explainer,
  explainerLabels,
  tour,
  tourLabels,
  guide,
};
