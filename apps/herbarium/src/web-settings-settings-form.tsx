// The settings form: the default lane and the daily cloud cap, checked with
// the settings model before they are saved. Drawn from the kit only.
"use client";
import * as React from "react";
import { Field } from "@fp/ui";
import { STRINGS } from "./ui/strings";
import { settingsErrors } from "./web-settings-model.js";

// The default of ctx.config operator_cap_max (DP-SETTINGS-01 §5): the host
// the tests build carries no config, so the cap above refuses at this line.
const OPERATOR_MAX = 100;

const LANE_OPTIONS: { value: string; label: string }[] = [
  { value: "prefer_on_device", label: STRINGS.settingsLanePreferDevice },
  { value: "only_on_device", label: STRINGS.settingsLaneOnlyDevice },
  { value: "prefer_in_cloud", label: STRINGS.settingsLanePreferCloud },
  { value: "only_in_cloud", label: STRINGS.settingsLaneOnlyCloud },
];

export function SettingsForm(props: {
  lane: string;
  cap: number;
  busy: boolean;
  onSave: (lane: string, cap: number) => void;
}): JSX.Element {
  const [lane, setLane] = React.useState(props.lane);
  const [capText, setCapText] = React.useState(String(props.cap));
  const parsed = Number(capText);
  const valid = Number.isInteger(parsed);
  const errors = valid
    ? settingsErrors({ dailyCloudCap: parsed, operatorMax: OPERATOR_MAX })
    : [];
  const blocked = props.busy || !valid || errors.length > 0;
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (!blocked) props.onSave(lane, parsed);
      }}
    >
      <Field label={STRINGS.settingsLane} htmlFor="settings-lane">
        <select
          id="settings-lane"
          value={lane}
          onChange={(event) => setLane(event.target.value)}
        >
          {LANE_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </Field>
      <Field label={STRINGS.settingsCap} htmlFor="settings-cap">
        <input
          id="settings-cap"
          type="number"
          min={0}
          value={capText}
          onChange={(event) => setCapText(event.target.value)}
        />
      </Field>
      {errors.map((error) => (
        <p key={error}>{error}</p>
      ))}
      <button type="submit" disabled={blocked}>
        {STRINGS.settingsSave}
      </button>
    </form>
  );
}
