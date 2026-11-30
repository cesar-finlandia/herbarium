// The details of one species, below the name: photographs with their credits, what the sources say, quick facts,
// the trait rules with the sentence each came from, and where to read more (CORE-27, CORE-38).
"use client";
import * as React from "react";
import type { CatalogEntry } from "./web-catalog.js";
import type { Evidence } from "./web-identify-namer.js";

function sectionLabel(key: string): string {
  const spaced = key.replace(/[_-]+/g, " ").trim();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

// A photograph is loaded from its address when the card opens. Without a connection, or when the load fails,
// the frame says so, and the photograph loads again by itself when the connection returns.
export function PhotoView(props: { url: string; alt: string }): JSX.Element {
  const [failed, setFailed] = React.useState(false);
  const [offline, setOffline] = React.useState(typeof navigator !== "undefined" && !navigator.onLine);
  const [attempt, setAttempt] = React.useState(0);
  React.useEffect(() => {
    const goOnline = (): void => {
      setOffline(false);
      setFailed(false);
      setAttempt((n) => n + 1);
    };
    const goOffline = (): void => setOffline(true);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
    };
  }, []);
  if (offline || failed) {
    return (
      <div className="hb-photo-missing" role="img" aria-label={props.alt}>
        {offline ? "Image will download when an internet connection is available." : "The image could not be loaded. It will load again when you open this card."}
      </div>
    );
  }
  return <img key={attempt} src={props.url} alt={props.alt} loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} />;
}

export function SpeciesDetails(props: { entry: CatalogEntry; evidence?: Evidence | null }): JSX.Element {
  const { entry, evidence } = props;
  const agreeing = new Set((evidence?.agree ?? []).map((rule) => `${rule.organ}.${rule.trait}=${rule.value}`));
  const facts = Object.entries(entry.facts ?? {});
  const sections = Object.entries(entry.description?.sections ?? {}).filter(([, text]) => text.trim() !== "");
  const commons = [...(entry.commonNames?.en ?? []), ...(entry.commonNames?.fi ?? []), ...(entry.commonNames?.sv ?? [])];
  return (
    <div className="hb-details">
      {entry.photos.length === 0 ? null : (
        <div className="hb-photo-row" aria-label="Photographs">
          {entry.photos.map((photo) => (
            <figure key={photo.url} className="hb-photo">
              <PhotoView url={photo.url} alt={`${entry.scientificName}, ${photo.organ}`} />
              <figcaption>
                {photo.organ === "" ? "" : `${photo.organ}. `}
                <a href={photo.sourcePage} target="_blank" rel="noreferrer">
                  {photo.artist === "" ? photo.credit : photo.artist}
                </a>
                {photo.licence === "" ? null : (
                  <>
                    , <a href={photo.licenceUrl} target="_blank" rel="noreferrer">{photo.licence}</a>
                  </>
                )}
              </figcaption>
            </figure>
          ))}
        </div>
      )}
      {entry.description === null || entry.description.summary === "" ? null : (
        <section>
          <h3>About</h3>
          <p>{entry.description.summary}</p>
        </section>
      )}
      {facts.length === 0 && commons.length === 0 ? null : (
        <section>
          <h3>Quick facts</h3>
          <dl className="hb-facts">
            <dt>Scientific name</dt>
            <dd><i>{entry.scientificName}</i> {entry.authority}</dd>
            {entry.family === "" ? null : (<><dt>Family</dt><dd>{entry.family}</dd></>)}
            {commons.length === 0 ? null : (<><dt>Also called</dt><dd>{[...new Set(commons)].slice(0, 6).join(", ")}</dd></>)}
            {facts.map(([key, value]) => (
              <React.Fragment key={key}>
                <dt>{sectionLabel(key)}</dt>
                <dd>{value}</dd>
              </React.Fragment>
            ))}
          </dl>
        </section>
      )}
      {sections.map(([key, text]) => (
        <details key={key}>
          <summary>{sectionLabel(key)}</summary>
          <p>{text}</p>
        </details>
      ))}
      {entry.rules.length === 0 ? null : (
        <section>
          <h3>How to tell it</h3>
          <ul className="hb-rules">
            {entry.rules.map((rule) => {
              const hit = agreeing.has(`${rule.organ}.${rule.trait}=${rule.value}`);
              return (
                <li key={`${rule.organ}.${rule.trait}.${rule.value}`} data-agree={hit ? "yes" : undefined}>
                  <strong>{hit ? "Seen in your photo: " : ""}{rule.organ} {rule.trait}: {rule.value}</strong>
                  <blockquote>{rule.quote}</blockquote>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      <section>
        <h3>Read more</h3>
        <ul>
          {entry.moreInfo.map((link) => (
            <li key={link.url}>
              <a href={link.url} target="_blank" rel="noreferrer">{link.label}</a>
            </li>
          ))}
        </ul>
        {entry.source === null ? null : (
          <p className="hb-credit">
            Text from <a href={entry.source.url} target="_blank" rel="noreferrer">{entry.source.name}</a>, licence{" "}
            <a href={entry.source.licenceUrl} target="_blank" rel="noreferrer">{entry.source.licence}</a>. Retrieved {entry.source.retrieved.slice(0, 10)}.
          </p>
        )}
      </section>
    </div>
  );
}
