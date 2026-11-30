// The flora at /dashboard/flora: search the preloaded plant catalog by name; open a species for its details.
"use client";
import * as React from "react";
import { displayName, loadIndex, searchIndex, startStoringText } from "./web-catalog.js";
import type { CatalogIndex } from "./web-catalog.js";

export default function Page(props: { params: Record<string, string> }): JSX.Element {
  void props.params;
  const [index, setIndex] = React.useState<CatalogIndex | null>(null);
  const [failed, setFailed] = React.useState(false);
  const [query, setQuery] = React.useState("");
  React.useEffect(() => {
    void loadIndex(fetch).then((loaded) => (loaded === null ? setFailed(true) : (setIndex(loaded), startStoringText(loaded))));
  }, []);
  const shown = React.useMemo(() => {
    if (index === null) return [];
    if (query.trim() === "") return [...index.species].sort((a, b) => a.s.localeCompare(b.s)).slice(0, 60);
    return searchIndex(index, query, 60);
  }, [index, query]);
  return (
    <div>
      <h1>Flora</h1>
      <label className="hb-search">
        <span className="hb-sr-only">Search plants</span>
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by common or scientific name" />
      </label>
      {failed ? <p role="alert" className="hb-error">The plant catalog could not be loaded.</p> : null}
      {index === null && !failed ? <p>Loading the catalog...</p> : null}
      {index === null ? null : (
        <p className="k-support">
          {query.trim() === "" ? `${index.species.length} plants in the catalog` : `${shown.length} found`}
        </p>
      )}
      <ul className="hb-flora-list">
        {shown.map((item) => {
          return (
            <li key={item.k}>
              <a href={`/dashboard/flora/${item.k}`}>
                <strong>{displayName(item)}</strong>
                <div><i>{item.s}</i>{item.f === "" ? "" : ` - ${item.f}`}</div>
              </a>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

