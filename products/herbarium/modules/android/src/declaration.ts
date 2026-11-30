const DECLARATION = {
  schema: 1 as const,
  applicationId: "app.herbarium.field",
  appName: "Herbarium",
  versionName: "1.0.0",
  versionCode: 1,
  hosts: ["herbarium.example.org"],
  links: ["/signin/verify", "/dashboard"],
  webUrl: {
    debug: "http://10.0.2.2:4114",
    release: "https://herbarium.example.org",
  },
  capabilities: [
    { id: "camera", useCases: ["UC-10", "UC-13"], scenarios: ["A-01"] },
    { id: "offline-sync", useCases: ["UC-03", "UC-11"], scenarios: ["A-02"] },
    { id: "deep-link", useCases: ["UC-15"], scenarios: ["A-03"] },
    { id: "share-out", useCases: ["UC-07"], scenarios: ["A-04"] },
    { id: "hybrid-inference", useCases: ["UC-03", "UC-10"], scenarios: ["A-05"] },
  ],
  permissions: [
    "android.permission.ACCESS_NETWORK_STATE",
    "android.permission.CAMERA",
    "android.permission.INTERNET",
  ],
  rationales: {
    "android.permission.CAMERA": "The camera photographs the specimen you want to identify.",
  },
  theme: {
    statusBar: "#12181E",
    background: "#12181E",
  },
};

export function declaration(): typeof DECLARATION {
  return structuredClone(DECLARATION);
}
