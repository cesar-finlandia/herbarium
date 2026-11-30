// One species of the catalog at /dashboard/flora/:id (the id is the catalog key).
"use client";
import * as React from "react";
import { loadEntry } from "./web-catalog.js";
import type { CatalogEntry } from "./web-catalog.js";
import { SpeciesDetails } from "./web-species-details.js";

export function SpeciesPage(props: { params: Record<string, string> }): JSX.Element {
  const key = Number(props.params["id"]);
  const [entry, setEntry] = React.useState<CatalogEntry | null | undefined>(undefined);
  React.useEffect(() => {
    void loadEntry(key, fetch).then(setEntry);
  }, [key]);
  return (
    <div>
      <p><a href="/dashboard/flora">&lt; Flora</a></p>
      {entry === undefined ? <p>Loading...</p> : null}
      {entry === null ? <p role="alert" className="hb-error">This plant is not in the catalog.</p> : null}
      {entry === undefined || entry === null ? null : (
        <>
          <h1>{entry.commonNames.en[0] ?? entry.commonNames.fi[0] ?? entry.scientificName}</h1>
          <p className="hb-scientific"><i>{entry.scientificName}</i>{entry.family === "" ? "" : ` - ${entry.family}`}</p>
          <SpeciesDetails entry={entry} />
        </>
      )}
    </div>
  );
}
export default SpeciesPage;

