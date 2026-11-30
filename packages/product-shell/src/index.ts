// The per-product web shell: real sign-in over the platform's accounts, header, session guard, starter.
export { AuthError, LOGIN_BASE, httpAuth } from "./auth.js";
export type { AuthPort, HttpAuthOptions, Session } from "./auth.js";
export { ShellHeader } from "./ShellHeader.js";
export type { ShellHeaderProps } from "./ShellHeader.js";
export { LoginScreen } from "./LoginScreen.js";
export type { LoginScreenProps } from "./LoginScreen.js";
export { SignupScreen } from "./SignupScreen.js";
export type { SignupScreenProps } from "./SignupScreen.js";
export { ConfirmEmailScreen, ForgotPasswordScreen, ResetPasswordScreen } from "./RecoveryScreens.js";
export type { RecoveryScreenProps } from "./RecoveryScreens.js";
export { RequireSession } from "./RequireSession.js";
export { parseFingerprints, serveAssetLinks } from "./assetlinks.js";
export type { AssetLinksDeclaration, HttpAnswer } from "./assetlinks.js";
export { AccountDeletionPage, linkify, parseAccountDeletionDoc } from "./deletion.js";
export type { AccountDeletionContent, AccountDeletionPageProps, DeletionBlock, DeletionSection } from "./deletion.js";
// The server-only names (wrapManaged, writeStarter: they use node:crypto and node:fs) are in "./server", exported
// as "@fp/product-shell/server". This barrel is imported by client components and must stay free of node: modules.
