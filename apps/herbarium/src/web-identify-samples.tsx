// The "Upload Sample" dialog: four photographs the owner took, so a person without a plant at hand can try the app.
// The captions are the owner's labels for the photographs (guesses, not ground truth); the app names each photo on its own.
"use client";
import * as React from "react";

export const SAMPLES: { n: number; caption: string }[] = [
  { n: 1, caption: "Christmas rose" },
  { n: 2, caption: "Norway spruce" },
  { n: 3, caption: "Rhododendron" },
  { n: 4, caption: "Spruce cone" },
];

export function SamplesDialog(props: {
  samples: { n: number; caption: string }[];
  onPick: (n: number) => void;
  onClose: () => void;
}): JSX.Element {
  return (
    <div className="hb-dialog-backdrop" role="presentation" onClick={props.onClose}>
      <div className="hb-dialog" role="dialog" aria-modal="true" aria-label="Sample photos" onClick={(e) => e.stopPropagation()}>
        <h2>Pick a sample photo</h2>
        <ul className="hb-sample-grid">
          {props.samples.map((sample) => (
            <li key={sample.n}>
              <button type="button" onClick={() => props.onPick(sample.n)}>
                <img src={`/samples/sample-${sample.n}.jpg`} alt={sample.caption} loading="lazy" />
                <span>{sample.caption}</span>
              </button>
            </li>
          ))}
        </ul>
        <button type="button" className="hb-secondary-button" onClick={props.onClose}>Close</button>
      </div>
    </div>
  );
}
