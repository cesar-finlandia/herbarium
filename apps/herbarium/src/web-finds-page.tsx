// My finds at /dashboard/finds: the plants this person identified on this device.
"use client";
import * as React from "react";
import { loadFinds, removeFind } from "./web-finds.js";
import type { Find } from "./web-finds.js";

export default function Page(props: { params: Record<string, string> }): JSX.Element {
  void props.params;
  const [finds, setFinds] = React.useState<Find[] | null>(null);
  React.useEffect(() => setFinds(loadFinds()), []);
  return (
    <div>
      <h1>My finds</h1>
      {finds === null ? null : finds.length === 0 ? (
        <p>Nothing here yet. <a href="/dashboard">Identify a plant</a> and it is kept here.</p>
      ) : (
        <ul className="hb-finds">
          {finds.map((find) => (
            <li key={find.id}>
              <img src={find.thumb} alt="" width={64} height={64} />
              <div>
                {find.key === null ? (
                  <strong>{find.title}</strong>
                ) : (
                  <a href={`/dashboard/flora/${find.key}`}><strong>{find.title}</strong></a>
                )}
                <div><i>{find.scientific}</i></div>
                <div className="k-support">{find.at.slice(0, 10)}</div>
              </div>
              <button type="button" onClick={() => setFinds(removeFind(find.id))}>Remove</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

