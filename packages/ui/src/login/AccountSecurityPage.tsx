"use client";
import * as React from "react";
import { Button } from "../primitives/Button.js";
import { Input } from "../primitives/Input.js";
import { Dialog } from "../primitives/Dialog.js";
import { Badge } from "../primitives/Badge.js";
import { LOGIN_STRINGS_EN } from "./strings.js";
import type { AccountSecurityPageProps } from "./types.js";
import { formatUtc, relativeUse } from "./format.js";
import { ensureAuthStyle } from "./parts.js";

const STYLE_ID = "fpl-login-style";
const STYLE_TEXT =
  ".fpl-form{display:flex;flex-direction:column;gap:16px;max-width:420px}" +
  ".fpl-code{font-size:32px;font-variant-numeric:tabular-nums;letter-spacing:0.12em;width:100%;box-sizing:border-box}" +
  ".fpl-or{text-align:center}" +
  ".fpl-details{display:grid;gap:4px}" +
  ".fpl-section{padding:16px 0;border-top:1px solid var(--color-border, #d8d3c8)}" +
  "@media (prefers-reduced-motion: reduce){.fpl-form,.fpl-code,.fpl-or,.fpl-details,.fpl-section{transition:none}}";

function ensureLoginStyle(): void {
  if (typeof document === "undefined") return;
  if (document.getElementById(STYLE_ID)) return;
  const s = document.createElement("style");
  s.id = STYLE_ID;
  s.textContent = STYLE_TEXT;
  document.head.appendChild(s);
}

export function AccountSecurityPage(props: AccountSecurityPageProps): JSX.Element {
  if (typeof document !== "undefined") {
    ensureLoginStyle();
    ensureAuthStyle();
  }
  const strings = props.strings ?? LOGIN_STRINGS_EN;
  const format = props.formatDate ?? formatUtc;
  const [totpCode, setTotpCode] = React.useState("");
  const [renamingId, setRenamingId] = React.useState<string | null>(null);
  const [renameName, setRenameName] = React.useState("");
  const [emailOpen, setEmailOpen] = React.useState(false);
  const [newEmail, setNewEmail] = React.useState("");
  const [deleteOpen, setDeleteOpen] = React.useState(false);

  const google = props.providers.find((p) => p.provider === "google") ?? null;
  const showGoogle = props.googleAvailable || google !== null;
  const microsoft = props.providers.find((p) => p.provider === "microsoft") ?? null;
  const showMicrosoft = props.microsoftAvailable === true || microsoft !== null;
  const totp = props.totp;
  const password = props.password;
  const now = new Date();

  return (
    <main data-testid="account-security" style={{ maxWidth: 720 }}>
      <h1 style={{ fontSize: "28px", fontWeight: 600, lineHeight: 1.2, margin: 0 }}>{strings.accountTitle}</h1>
      {props.errorMessage !== null ? (
        <p role="alert" style={{ fontSize: "14px", lineHeight: 1.5 }}>
          {props.errorMessage}
        </p>
      ) : null}

      <section className="fpl-section">
        <h2 style={{ fontSize: "20px", fontWeight: 600 }}>{strings.passkeysTitle}</h2>
        {props.passkeys.length === 0 ? (
          <p style={{ fontSize: "14px", lineHeight: 1.5 }}>{strings.passkeysEmpty}</p>
        ) : (
          <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: "8px" }}>
            {props.passkeys.map((k) => (
              <li key={k.credentialId} style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
                <span style={{ fontSize: "14px" }}>{k.name}</span>
                <span style={{ fontSize: "13px" }}>{format(k.createdAt)}</span>
                <span style={{ fontSize: "13px" }}>{relativeUse(k.lastUsedAt, now)}</span>
                <Button
                  variant="secondary"
                  disabled={props.busy}
                  onClick={() => {
                    setRenamingId(k.credentialId);
                    setRenameName(k.name);
                  }}
                >
                  {strings.passkeyRename}
                </Button>
                <Button
                  variant="secondary"
                  disabled={props.busy}
                  onClick={() => props.onRemovePasskey(k.credentialId)}
                >
                  {strings.passkeyRemove}
                </Button>
              </li>
            ))}
          </ul>
        )}
        <Button disabled={props.busy} onClick={props.onAddPasskey}>
          {strings.passkeyAdd}
        </Button>
        <Dialog
          open={renamingId !== null}
          title={strings.passkeyRename}
          onOpenChange={(o) => {
            if (!o) setRenamingId(null);
          }}
        >
          <Input id="fpl-passkey-name" label={strings.passkeyNew} value={renameName} onChange={setRenameName} />
          <Button
            disabled={props.busy}
            onClick={() => {
              if (renamingId !== null) props.onRenamePasskey(renamingId, renameName);
              setRenamingId(null);
            }}
          >
            {strings.save}
          </Button>
        </Dialog>
      </section>

      {showGoogle ? (
        <section className="fpl-section">
          <h2 style={{ fontSize: "20px", fontWeight: 600 }}>{strings.googleTitle}</h2>
          {google !== null ? (
            <>
              <p style={{ fontSize: "14px", lineHeight: 1.5 }}>{strings.googleLinked(google.emailAtProvider)}</p>
              <Button variant="secondary" disabled={props.busy} onClick={props.onUnlinkGoogle}>
                {strings.googleUnlink}
              </Button>
            </>
          ) : (
            <p style={{ fontSize: "14px", lineHeight: 1.5 }}>{strings.googleNot}</p>
          )}
        </section>
      ) : null}

      {showMicrosoft ? (
        <section className="fpl-section">
          <h2 style={{ fontSize: "20px", fontWeight: 600 }}>{strings.microsoftTitle}</h2>
          {microsoft !== null ? (
            <>
              <p style={{ fontSize: "14px", lineHeight: 1.5 }}>{strings.microsoftLinked(microsoft.emailAtProvider)}</p>
              <Button variant="secondary" disabled={props.busy} onClick={() => props.onUnlinkMicrosoft?.()}>
                {strings.microsoftUnlink}
              </Button>
            </>
          ) : (
            <>
              <p style={{ fontSize: "14px", lineHeight: 1.5 }}>{strings.microsoftNot}</p>
              <Button variant="secondary" disabled={props.busy} onClick={() => props.onLinkMicrosoft?.()}>
                {strings.microsoftLink}
              </Button>
            </>
          )}
        </section>
      ) : null}

      {password !== undefined && password.available ? (
        <section className="fpl-section">
          <h2 style={{ fontSize: "20px", fontWeight: 600 }}>{strings.passwordTitle}</h2>
          <p style={{ fontSize: "14px", lineHeight: 1.5 }}>
            {password.hasPassword ? strings.passwordSetText : strings.passwordNotSetText}
          </p>
          {password.linkSent ? (
            <p role="status" style={{ fontSize: "14px", lineHeight: 1.5 }}>
              {strings.passwordLinkSent}
            </p>
          ) : (
            <Button variant="secondary" disabled={props.busy} onClick={password.onSendLink}>
              {password.hasPassword ? strings.passwordChangeByEmail : strings.passwordSetByEmail}
            </Button>
          )}
        </section>
      ) : null}

      {totp !== undefined && totp.available ? (
        <section className="fpl-section" data-testid="totp-section">
          <h2 style={{ fontSize: "20px", fontWeight: 600 }}>{strings.totpTitle}</h2>
          {totp.recoveryCodes !== null ? (
            <div className="fpl-stack" data-testid="recovery-codes">
              <h3 style={{ fontSize: "16px", fontWeight: 600, margin: 0 }}>{strings.recoveryTitle}</h3>
              <p style={{ fontSize: "14px", lineHeight: 1.5 }}>{strings.recoverySaveBody}</p>
              <ul className="fpl-codes">
                {totp.recoveryCodes.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
              <Button disabled={props.busy} onClick={totp.onRecoveryCodesSaved}>
                {strings.recoverySaved}
              </Button>
            </div>
          ) : totp.enrolment !== null ? (
            <form
              className="fpl-stack"
              onSubmit={(e) => {
                e.preventDefault();
                totp.onConfirm(totpCode.replace(/[\s-]/g, ""));
              }}
            >
              <p style={{ fontSize: "14px", lineHeight: 1.5 }}>{strings.totpSetupBody}</p>
              <p style={{ fontSize: "13px", margin: 0 }}>{strings.totpSecretLabel}</p>
              <p className="fpl-secret" data-testid="totp-secret">
                {totp.enrolment.secret.replace(/(.{4})/g, "$1 ").trim()}
              </p>
              <a href={totp.enrolment.otpauthUri}>{strings.totpOpenApp}</a>
              <label htmlFor="fpl-totp-code" style={{ fontSize: "14px", fontWeight: 500 }}>
                {strings.totpConfirmLabel}
              </label>
              <input
                id="fpl-totp-code"
                name="code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={10}
                aria-label={strings.totpConfirmLabel}
                className="fpl-code"
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value)}
              />
              {totp.enrolment.errorMessage !== null ? (
                <p role="alert" className="fpl-alert">
                  {totp.enrolment.errorMessage}
                </p>
              ) : null}
              <Button type="submit" loading={totp.enrolment.phase === "verifying"}>
                {strings.totpConfirm}
              </Button>
              <Button variant="ghost" disabled={props.busy} onClick={totp.onCancel}>
                {strings.stepCancel}
              </Button>
            </form>
          ) : totp.enrolled ? (
            <>
              <p style={{ fontSize: "14px", lineHeight: 1.5 }}>{strings.totpOn(totp.recoveryCodesRemaining)}</p>
              <Button variant="secondary" disabled={props.busy} onClick={totp.onRegenerate}>
                {strings.recoveryRegenerate}
              </Button>
              <Button variant="secondary" disabled={props.busy} onClick={totp.onDisable}>
                {strings.totpDisable}
              </Button>
            </>
          ) : (
            <>
              <p style={{ fontSize: "14px", lineHeight: 1.5 }}>{strings.totpOff}</p>
              <Button disabled={props.busy} onClick={totp.onStart}>
                {strings.totpEnable}
              </Button>
            </>
          )}
        </section>
      ) : null}

      <section className="fpl-section">
        <h2 style={{ fontSize: "20px", fontWeight: 600 }}>{strings.devicesTitle}</h2>
        <table>
          <thead>
            <tr>
              <th scope="col">{strings.deviceBrowser}</th>
              <th scope="col">{strings.deviceCountry}</th>
              <th scope="col">{strings.deviceSignedIn}</th>
              <th scope="col">{strings.deviceActive}</th>
              <th scope="col"></th>
            </tr>
          </thead>
          <tbody>
            {props.sessions.map((s) => (
              <tr key={s.sessionId}>
                <td style={{ fontSize: "14px" }}>{s.browserSummary}</td>
                <td style={{ fontSize: "14px" }}>{s.country ?? strings.linkUnknown}</td>
                <td style={{ fontSize: "13px" }}>{format(s.createdAt)}</td>
                <td style={{ fontSize: "13px" }}>{format(s.lastSeenAt)}</td>
                <td>
                  {s.current ? (
                    <Badge>{strings.deviceThis}</Badge>
                  ) : (
                    <Button variant="secondary" disabled={props.busy} onClick={() => props.onRevokeSession(s.sessionId)}>
                      {strings.deviceSignOut}
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <Button variant="secondary" disabled={props.busy} onClick={props.onSignOutOthers}>
          {strings.signOutOthers}
        </Button>
        <Button variant="secondary" disabled={props.busy} onClick={props.onSignOutEverywhere}>
          {strings.signOutEverywhere}
        </Button>
      </section>

      <section className="fpl-section">
        <h2 style={{ fontSize: "20px", fontWeight: 600 }}>{strings.emailTitle}</h2>
        <p style={{ fontSize: "14px", lineHeight: 1.5 }}>{props.email}</p>
        <Button variant="secondary" disabled={props.busy} onClick={() => setEmailOpen(true)}>
          {strings.emailChange}
        </Button>
        {props.pendingEmailChange !== null ? (
          <p style={{ fontSize: "14px", lineHeight: 1.5 }}>
            {strings.emailPending(props.pendingEmailChange.newEmailMasked)}
          </p>
        ) : null}
        <Dialog
          open={emailOpen}
          title={strings.emailChange}
          onOpenChange={(o) => {
            if (!o) setEmailOpen(false);
          }}
        >
          <Input id="fpl-new-email" type="email" label={strings.emailNew} value={newEmail} onChange={setNewEmail} />
          <Button
            disabled={props.busy}
            onClick={() => {
              props.onChangeEmail(newEmail);
              setEmailOpen(false);
            }}
          >
            {strings.save}
          </Button>
        </Dialog>
      </section>

      <section className="fpl-section">
        <h2 style={{ fontSize: "20px", fontWeight: 600 }}>{strings.dataTitle}</h2>
        <Button variant="secondary" disabled={props.busy} onClick={props.onExport}>
          {strings.dataExport}
        </Button>
        <Button variant="secondary" disabled={props.busy} onClick={() => setDeleteOpen(true)}>
          {strings.deleteOpen}
        </Button>
        <Dialog
          open={deleteOpen}
          title={strings.deleteTitle}
          description={strings.deleteBody}
          onOpenChange={(o) => {
            if (!o) setDeleteOpen(false);
          }}
        >
          <Button variant="danger" disabled={props.busy} onClick={props.onDeleteAccount}>
            {strings.deleteConfirm}
          </Button>
          <Button
            variant="ghost"
            disabled={props.busy}
            onClick={() => setDeleteOpen(false)}
          >
            {strings.stepCancel}
          </Button>
        </Dialog>
      </section>
    </main>
  );
}
