// The settings and account screen at /dashboard/settings: the lane and cap
// form, the day-log export in both formats and the account deletion with its
// typed phrase. Reads the product only through the workspace contract via
// the browser host.
"use client";
import * as React from "react";
import type { ModuleHost } from "@fp/contract";
import { HelpButton, Message, Surface, renderTemplate } from "@fp/ui/craft";
import {
  contract as workspaceContract,
} from "../../../products/herbarium/modules/workspace/contract/index.js";
import { createBaseContext } from "./host/base-context.js";
import { createBrowserHost } from "./host/browser-host.js";
import { createPageAi } from "./host/page-host.js";
import { openDeviceDb } from "./host/device-db.js";
import { STRINGS } from "./ui/strings";
import { REGION_HELP } from "./ui/helpContent";
import { DeletionDialog } from "./web-settings-deletion-dialog.js";
import { SettingsForm } from "./web-settings-settings-form.js";

const DEVICE_DB = "herbarium-device";

interface SettingsPageDeps {
  host?: ModuleHost;
}

interface Settings {
  lanes: { defaultLane: string; forestMode: boolean };
  limits: { dailyCloudCap: number; retentionDays: number };
  sensitiveDefault: boolean;
}

interface ExportDone {
  fileRef: string;
  emptyFields: string[];
}


export default function Page(props: {
  params: Record<string, string>;
  deps?: SettingsPageDeps;
}): JSX.Element {
  void props.params;
  const deps = props.deps;
  const [host, setHost] = React.useState<ModuleHost | null>(null);
  const [envError, setEnvError] = React.useState<string | null>(null);
  const [settings, setSettings] = React.useState<Settings | null>(null);
  const [dayLogId, setDayLogId] = React.useState("");
  const [saved, setSaved] = React.useState(false);
  const [exported, setExported] = React.useState<ExportDone | null>(null);
  const [dialog, setDialog] = React.useState(false);
  const [typed, setTyped] = React.useState("");
  const [deleted, setDeleted] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [action, setAction] = React.useState<string>(STRINGS.settingsReadAction);
  const opCount = React.useRef(0);

  function nextOp(): string {
    opCount.current += 1;
    return `op-settings-${Date.now()}-${opCount.current}`;
  }

  React.useEffect(() => {
    let cancelled = false;
    async function setup(): Promise<void> {
      try {
        const device = await openDeviceDb(indexedDB, DEVICE_DB);
        const ready =
          deps?.host ??
          createBrowserHost({
            base: createBaseContext({
              tenantId: "device",
              principalId: null,
              db: device.db,
              files: device.files,
              ai: await createPageAi({}),
              config: {},
            }),
            fetcher: fetch,
            origin: window.location.origin,
          });
        const started = ready.start();
        if (cancelled) return;
        if (started.status === "error") {
          setError(started.error.userMessage);
          return;
        }
        setHost(ready);
      } catch {
        if (!cancelled) setEnvError(STRINGS.captureStorageBlocked);
      }
    }
    void setup();
    return () => {
      cancelled = true;
    };
  }, []);

  const api = React.useMemo(
    () => (host === null ? null : host.client("web", workspaceContract)),
    [host],
  );

  React.useEffect(() => {
    if (api === null) return;
    const client = api;
    let cancelled = false;
    async function load(): Promise<void> {
      const logs = await client.list_day_logs({});
      if (cancelled) return;
      if (logs.status === "error") {
        setError(logs.error.userMessage);
        return;
      }
      if (logs.value.items.length > 0) setDayLogId(logs.value.items[0].id);
      const current = await client.manage_account({ opId: nextOp() });
      if (cancelled) return;
      if (current.status === "error") {
        setError(current.error.userMessage);
        return;
      }
      setSettings(current.value.settings as Settings);
    }
    void load();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api]);

  async function save(lane: string, cap: number): Promise<void> {
    if (api === null) return;
    setBusy(true);
    setAction(STRINGS.settingsSaveAction);
    const done = await api.manage_account({
      opId: nextOp(),
      defaultLane: lane as "prefer_on_device",
      dailyCloudCap: cap,
    });
    setBusy(false);
    if (done.status === "error") {
      setError(done.error.userMessage);
      return;
    }
    setError(null);
    setSettings(done.value.settings as Settings);
    setSaved(true);
  }

  async function exportDayLog(format: "pack" | "darwin_core"): Promise<void> {
    if (api === null || dayLogId === "") return;
    setBusy(true);
    setAction(STRINGS.settingsExportAction);
    const done = await api.export_records({
      opId: nextOp(),
      dayLogId,
      format,
      keepCoordinates: false,
    });
    setBusy(false);
    if (done.status === "error") {
      setError(done.error.userMessage);
      return;
    }
    setError(null);
    setExported({ fileRef: done.value.fileRef, emptyFields: done.value.emptyFields });
  }

  async function removeAccount(): Promise<void> {
    if (api === null) return;
    setBusy(true);
    setAction(STRINGS.settingsDeleteAction);
    const done = await api.delete_account({ opId: nextOp(), confirmation: typed });
    setBusy(false);
    if (done.status === "error") {
      setError(done.error.userMessage);
      return;
    }
    setDialog(false);
    setDeleted(done.value.purgeAfter);
  }

  if (deleted !== null) {
    return (
      <main>
        <h1>{STRINGS.settingsTitle}</h1>
        <p>{STRINGS.settingsDeleted}</p>
        <p>{deleted}</p>
      </main>
    );
  }
  if (host === null && envError === null) {
    return (
      <main>
        <h1>{STRINGS.settingsTitle}</h1>
        <p>{STRINGS.settingsLoading}</p>
      </main>
    );
  }
  return (
    <main>
      <h1>{STRINGS.settingsTitle}</h1>
      {envError === null ? null : (
        <Message kind="callout" tone="danger" title={STRINGS.captureStorageTitle}>
          <p>{envError}</p>
        </Message>
      )}
      {error === null ? null : (
        <Message
          kind="callout"
          tone="danger"
          title={renderTemplate(STRINGS.saveFailed, { action })}
        >
          <p>{error}</p>
        </Message>
      )}
      {settings === null ? (
        <p>{STRINGS.settingsLoading}</p>
      ) : (
        <div>
          <Surface kind="card">
          <div data-help-anchor="settings-lane">
          <HelpButton regionId="settings-lane" doc={REGION_HELP["settings-lane"]} />
          <SettingsForm
            key={`${settings.lanes.defaultLane}-${settings.limits.dailyCloudCap}`}
            lane={settings.lanes.defaultLane}
            cap={settings.limits.dailyCloudCap}
            busy={busy}
            onSave={(lane, cap) => void save(lane, cap)}
          />
          </div>
          </Surface>
          {saved ? <p>{STRINGS.settingsSaved}</p> : null}
          <Surface kind="card">
          <section aria-label={STRINGS.settingsExport} data-help-anchor="settings-export">
            <h2>{STRINGS.settingsExport}</h2>
            <HelpButton regionId="settings-export" doc={REGION_HELP["settings-export"]} />
            {/* Walk defect W-02 (WU-E2E-07): the pair needs a wrapping row;
               at 390 px the unbroken pair clipped its card. */}
            <div className="hb-actions">
            <button
              type="button"
              disabled={busy || dayLogId === ""}
              onClick={() => void exportDayLog("pack")}
            >
              {STRINGS.settingsExportPack}
            </button>
            <button
              type="button"
              disabled={busy || dayLogId === ""}
              onClick={() => void exportDayLog("darwin_core")}
            >
              {STRINGS.settingsExportDarwin}
            </button>
            </div>
            {exported === null ? null : (
              <div>
                <p>{STRINGS.settingsExported}</p>
                <p>{exported.fileRef}</p>
                {exported.emptyFields.length === 0 ? null : (
                  <div>
                    <p>{STRINGS.settingsEmptyFields}</p>
                    <ul>
                      {exported.emptyFields.map((field) => (
                        <li key={field}>{field}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </section>
          </Surface>
          <Surface kind="card">
          <section aria-label={STRINGS.settingsDelete} data-help-anchor="settings-delete">
            <h2>{STRINGS.settingsDelete}</h2>
            <HelpButton regionId="settings-delete" doc={REGION_HELP["settings-delete"]} />
            <p>{STRINGS.settingsRetention}</p>
            {dialog ? (
              <DeletionDialog
                typed={typed}
                busy={busy}
                onType={setTyped}
                onConfirm={() => void removeAccount()}
                onClose={() => setDialog(false)}
              />
            ) : (
              <button type="button" onClick={() => setDialog(true)}>
                {STRINGS.settingsDelete}
              </button>
            )}
          </section>
          </Surface>
        </div>
      )}
    </main>
  );
}
