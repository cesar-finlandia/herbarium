// @fp/ui login types - the props of the login components
import type { LoginStrings } from "./strings.js";

export type SignInPhase =
  | "idle"
  | "sending"
  | "signing_in"
  | "code"
  | "verifying"
  | "second_factor"
  | "second_factor_verifying"
  | "not_activated"
  | "success"
  | "frozen"
  | "rate_limited"
  | "provider_outage";

/** Which methods this surface offers; a method that is absent or false does not appear on the screen at all. */
export interface SignInMethods {
  email: boolean;
  passkey: boolean;
  google: boolean;
  microsoft?: boolean;
  password?: boolean;
  totp?: boolean;
}

/** Where the sibling screens live on this product; a missing link is a link that is not shown (the product must provide them all). */
export interface AuthLinks {
  login?: string;
  signup?: string;
  forgot?: string;
  activate?: string;
}

export type AuthMode = "login" | "signup";

/** An error that belongs to one field of the form (R5: rendered next to the field, never as a crash page). */
export interface FieldError {
  field: "email" | "password" | "passwordConfirm";
  message: string;
}

export interface PasskeyCeremony {
  getOptions(): Promise<Record<string, unknown>>;
  submit(response: unknown): Promise<void>;
}

export interface SignInScreenProps {
  brandName: string;
  supportUrl: string;
  methods: SignInMethods;
  phase: SignInPhase;
  email: string;
  errorMessage: string | null;
  retryAfterSeconds: number | null;
  resendInSeconds: number;
  onSubmitEmail(email: string): void;
  onSubmitCode(code: string): void;
  onResend(): void;
  onChangeEmail(): void;
  onGoogle(): void;
  passkey: PasskeyCeremony | null;
  onPasskeyFailed(message: string): void;
  strings?: LoginStrings;
  /** login (default) welcomes back; signup invites account creation and names creation on confirm. */
  mode?: AuthMode;
  /** From the surface configuration: a closed sign-up shows an honest invitation notice instead of the form. */
  signUpPolicy?: "open" | "invite_only";
  termsUrl?: string;
  privacyUrl?: string;
  links?: AuthLinks;
  /** "Stay signed in": unchecked by default (LOGIN-UI-05). */
  remember?: boolean;
  onRememberChange?(remember: boolean): void;
  /** The password form (login) or the sign-up form (signup, with passwordConfirm). */
  onSubmitPassword?(input: { email: string; password: string; passwordConfirm: string }): void;
  onMicrosoft?(): void;
  onSubmitSecondFactor?(input: { code?: string; recoveryCode?: string }): void;
  /** The inline resend path of the not-confirmed state. */
  onResendConfirmation?(): void;
  fieldError?: FieldError | null;
  passwordMinLength?: number;
  /** What the code form confirms: a sign-in, or a new account. */
  codeKind?: "signin" | "signup";
  /** True once the inline confirmation was sent again. */
  confirmationResent?: boolean;
}

export type AuthScreenProps = SignInScreenProps;

export interface LinkPreviewView {
  requestedAt: Date;
  country: string | null;
  browser: string;
  emailMasked: string;
}

export interface LinkLandingProps {
  brandName: string;
  phase: "loading" | "ready" | "exchanging" | "invalid" | "success";
  preview: LinkPreviewView | null;
  signInHref: string;
  /** What the link does; sign-in when absent. */
  kind?: "signin" | "activate";
  /** The message to show in the invalid state (for example, open the sign-up browser again); the plain invalid text when absent. */
  invalidMessage?: string | null;
  /** "Stay signed in" beside the confirm button; shown only when the host provides the handler. */
  remember?: boolean;
  onRememberChange?(remember: boolean): void;
  onContinue(): void;
  formatDate?: (d: Date) => string;
  strings?: LoginStrings;
}

export interface StepUpPanelProps {
  open: boolean;
  methods: ("passkey" | "email_code")[];
  phase: "choose" | "sending" | "code" | "verifying" | "failed";
  errorMessage: string | null;
  resendInSeconds: number;
  passkey: PasskeyCeremony | null;
  onSendCode(): void;
  onSubmitCode(code: string): void;
  onClose(): void;
  onPasskeyFailed(message: string): void;
  strings?: LoginStrings;
}

export interface PasskeyItem {
  credentialId: string;
  name: string;
  createdAt: Date;
  lastUsedAt: Date | null;
}

export interface ProviderItem {
  provider: "google" | "microsoft";
  emailAtProvider: string;
}

export interface TotpEnrolment {
  secret: string;
  otpauthUri: string;
  phase: "ready" | "verifying" | "failed";
  errorMessage: string | null;
}

export interface TotpSection {
  available: boolean;
  enrolled: boolean;
  recoveryCodesRemaining: number;
  /** Set while the person is turning it on. */
  enrolment: TotpEnrolment | null;
  /** The ten codes, shown once right after turning it on or asking for new ones. */
  recoveryCodes: string[] | null;
  onStart(): void;
  onConfirm(code: string): void;
  onCancel(): void;
  onDisable(): void;
  onRegenerate(): void;
  onRecoveryCodesSaved(): void;
}

export interface PasswordSection {
  available: boolean;
  hasPassword: boolean;
  /** A reset link goes to the account's own address: the only way to set or change the password. */
  linkSent: boolean;
  onSendLink(): void;
}

export interface SessionItem {
  sessionId: string;
  browserSummary: string;
  country: string | null;
  createdAt: Date;
  lastSeenAt: Date;
  current: boolean;
}

export interface AccountSecurityPageProps {
  email: string;
  passkeys: PasskeyItem[];
  providers: ProviderItem[];
  googleAvailable: boolean;
  microsoftAvailable?: boolean;
  onLinkMicrosoft?(): void;
  onUnlinkMicrosoft?(): void;
  password?: PasswordSection;
  totp?: TotpSection;
  sessions: SessionItem[];
  pendingEmailChange: { newEmailMasked: string; effectiveAt: Date | null } | null;
  busy: boolean;
  errorMessage: string | null;
  onAddPasskey(): void;
  onRenamePasskey(credentialId: string, name: string): void;
  onRemovePasskey(credentialId: string): void;
  onUnlinkGoogle(): void;
  onRevokeSession(sessionId: string): void;
  onSignOutOthers(): void;
  onSignOutEverywhere(): void;
  onChangeEmail(newEmail: string): void;
  onExport(): void;
  onDeleteAccount(): void;
  formatDate?: (d: Date) => string;
  strings?: LoginStrings;
}

export interface PasskeyOfferProps {
  onEnrol(): void;
  onDismiss(): void;
  busy: boolean;
  strings?: LoginStrings;
}

export interface ActivateScreenProps {
  brandName: string;
  /** idle: the email form; sent: check your inbox; activated: the address is already confirmed, go to sign in. */
  phase: "idle" | "sending" | "sent" | "activated" | "rate_limited" | "provider_outage";
  email: string;
  errorMessage: string | null;
  retryAfterSeconds: number | null;
  resendInSeconds: number;
  links: AuthLinks;
  onSubmit(email: string): void;
  onResend(): void;
  onChangeEmail(): void;
  strings?: LoginStrings;
}

export interface ForgotScreenProps {
  brandName: string;
  phase: "idle" | "sending" | "sent" | "rate_limited" | "provider_outage";
  email: string;
  errorMessage: string | null;
  retryAfterSeconds: number | null;
  resendInSeconds: number;
  links: AuthLinks;
  onSubmit(email: string): void;
  onResend(): void;
  onChangeEmail(): void;
  strings?: LoginStrings;
}

export interface ResetScreenProps {
  brandName: string;
  /** checking: the link is being looked at; token_invalid: expired, used or unknown (a field-level error, not a dead end). */
  phase: "checking" | "idle" | "saving" | "done" | "token_invalid" | "rate_limited" | "provider_outage";
  errorMessage: string | null;
  fieldError: FieldError | null;
  passwordMinLength: number;
  links: AuthLinks;
  onSubmit(input: { newPassword: string; passwordConfirm: string }): void;
  strings?: LoginStrings;
}

export interface CookieConsentProps {
  brandName: string;
  /** Where the privacy policy lives; the notice is never rendered without it. */
  privacyUrl: string;
  /** Where the choice is remembered on this device (a per-product key). */
  storageKey: string;
  strings?: LoginStrings;
  /** Called once with the person's choice. Necessary cookies are the only ones that exist either way. */
  onChoice?(choice: "accepted" | "rejected"): void;
}
