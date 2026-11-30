export const LISTING: {
  appName: string;
  shortDescription: string;
  fullDescription: string;
  category: string;
  contentRating: string;
  privacyUrlPath: string;
  deletionUrlPath: string;
  screenshots: { route: string; headline: string; theme: "dark" }[];
} = {
  appName: "Herbarium",
  shortDescription: "Identify plants offline. Every name comes with its evidence.",
  fullDescription:
    "Herbarium is a field botany notebook. Photograph a leaf, a flower or a fruit " +
    "and the app reads its traits on your phone, even with no signal, then checks " +
    "them against the published key you chose. It admits a name only when the traits " +
    "support it, at the lowest rank the evidence allows, and shows how many of the " +
    "key's traits agree. When two species look alike it shows a comparison plate " +
    "with the one trait that separates them and the key section that says so. Mark " +
    "a rare plant as sensitive and it never leaves your device. Records, key packs " +
    "and the map work offline and sync when you are back in range. Invite your society " +
    "to an outing, share cards with the licence of every photograph, and export " +
    "your day-log in Darwin Core.",
  category: "Education",
  contentRating: "Everyone",
  privacyUrlPath: "/privacy",
  deletionUrlPath: "/account-deletion",
  screenshots: [
    {
      route: "/dashboard/capture",
      headline: "Photograph a specimen, even with no signal",
      theme: "dark",
    },
    {
      route: "/dashboard/records",
      headline: "Every name comes with evidence",
      theme: "dark",
    },
    {
      route: "/dashboard/records",
      headline: "See the one trait that separates two lookalikes",
      theme: "dark",
    },
    {
      route: "/dashboard/records",
      headline: "Your day-log stays on your device",
      theme: "dark",
    },
    {
      route: "/dashboard/flora",
      headline: "Every species with its key and its credits",
      theme: "dark",
    },
    {
      route: "/dashboard/map",
      headline: "Share an outing with your society",
      theme: "dark",
    },
  ],
};
