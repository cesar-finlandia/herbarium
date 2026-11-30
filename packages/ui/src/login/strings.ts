// @fp/ui login strings - English resource file
export interface LoginStrings {
  signInTitle: (brand: string) => string;
  emailLabel: string;
  emailHint: string;
  continueEmail: string;
  sendingCode: string;
  or: string;
  usePasskey: string;
  continueGoogle: string;
  codeTitle: string;
  codeBody: (email: string) => string;
  codeLabel: string;
  signInButton: string;
  signingIn: string;
  resend: string;
  resendWait: (n: number) => string;
  changeEmail: string;
  successTitle: string;
  successBody: (brand: string) => string;
  frozen: string;
  rateLimitedIn: (n: number) => string;
  rateLimited: string;
  outage: string;
  linkLoading: string;
  linkTitle: string;
  linkBody: (brand: string, masked: string) => string;
  linkRequested: string;
  linkCountry: string;
  linkBrowser: string;
  linkUnknown: string;
  linkQuestion: string;
  linkYes: string;
  linkNotYou: string;
  linkInvalid: string;
  linkBack: string;
  stepTitle: string;
  stepBody: string;
  stepPasskey: string;
  stepEmail: string;
  stepCancel: string;
  accountTitle: string;
  passkeysTitle: string;
  passkeysEmpty: string;
  passkeyAdd: string;
  passkeyRename: string;
  passkeyRemove: string;
  passkeyNew: string;
  save: string;
  googleTitle: string;
  googleLinked: (email: string) => string;
  googleNot: string;
  googleUnlink: string;
  devicesTitle: string;
  deviceBrowser: string;
  deviceCountry: string;
  deviceSignedIn: string;
  deviceActive: string;
  deviceThis: string;
  deviceSignOut: string;
  signOutOthers: string;
  signOutEverywhere: string;
  emailTitle: string;
  emailChange: string;
  emailNew: string;
  emailPending: (masked: string) => string;
  dataTitle: string;
  dataExport: string;
  deleteOpen: string;
  deleteTitle: string;
  deleteBody: string;
  deleteConfirm: string;
  offerTitle: string;
  offerBody: string;
  offerEnrol: string;
  offerDismiss: string;
  cancelled: string;
  passkeyFailed: string;
  // Sign-in and sign-up first screen
  signInLead: string;
  signUpTitle: (brand: string) => string;
  signUpLead: string;
  passwordLabel: string;
  passwordConfirmLabel: string;
  passwordHint: (min: number) => string;
  passwordForgot: string;
  signUpButton: string;
  creatingAccount: string;
  codeInstead: string;
  signUpCodeInstead: string;
  continueMicrosoft: string;
  rememberLabel: string;
  moreOptions: string;
  helpSigningIn: string;
  helpSigningUp: string;
  legalLoginAgree: string;
  legalSignUpAgree: string;
  legalReadPrivacy: string;
  legalAnd: string;
  termsLabel: string;
  privacyLabel: string;
  newHere: string;
  createAccountLink: string;
  haveAccount: string;
  signInLink: string;
  noConfirmationLink: string;
  resendConfirmationLink: string;
  confirmCodeTitle: string;
  confirmCodeBody: (email: string) => string;
  confirmButton: string;
  invitedOnlyTitle: string;
  invitedOnlyBody: string;
  // Two-step verification at sign-in
  secondFactorTitle: string;
  secondFactorBody: string;
  secondFactorLabel: string;
  secondFactorSubmit: string;
  secondFactorVerifying: string;
  useRecoveryCode: string;
  useAuthenticator: string;
  recoveryLabel: string;
  recoveryBody: string;
  // Account not confirmed, password rules
  resendConfirmation: string;
  confirmationSent: string;
  passwordBreached: string;
  passwordSignInBreached: string;
  passwordTooShort: (min: number) => string;
  passwordTooLong: string;
  passwordMismatch: string;
  resetLink: string;
  // Confirmation screen (activate)
  activateTitle: string;
  activateBody: string;
  activateSend: string;
  activateSending: string;
  activateSentTitle: string;
  activateSentBody: string;
  activateResend: string;
  activateResendWait: (n: number) => string;
  activatedTitle: string;
  activatedBody: string;
  goToLogin: string;
  // Forgot and reset
  forgotTitle: string;
  forgotBody: string;
  forgotSend: string;
  forgotSentTitle: string;
  forgotSentBody: string;
  backToLogin: string;
  resetTitle: string;
  resetBody: string;
  resetNewLabel: string;
  resetRepeatLabel: string;
  resetSubmit: string;
  resetSaving: string;
  resetDoneTitle: string;
  resetDoneBody: string;
  resetTokenInvalid: string;
  resetRequestNew: string;
  // Confirmation and reset links
  activateLinkTitle: string;
  activateLinkBody: (brand: string, masked: string) => string;
  activateLinkQuestion: string;
  activateLinkYes: string;
  activateLinkNotYou: string;
  resetLinkLoading: string;
  // Account security: password, Microsoft, two-step verification
  passwordTitle: string;
  passwordSetText: string;
  passwordNotSetText: string;
  passwordChangeByEmail: string;
  passwordSetByEmail: string;
  passwordLinkSent: string;
  microsoftTitle: string;
  microsoftLinked: (email: string) => string;
  microsoftNot: string;
  microsoftLink: string;
  microsoftUnlink: string;
  totpTitle: string;
  totpOff: string;
  totpOn: (codesLeft: number) => string;
  totpEnable: string;
  totpDisable: string;
  totpSetupBody: string;
  totpSecretLabel: string;
  totpOpenApp: string;
  totpConfirmLabel: string;
  totpConfirm: string;
  recoveryTitle: string;
  recoverySaveBody: string;
  recoverySaved: string;
  recoveryRegenerate: string;
  // Cookie notice
  consentTitle: string;
  consentBody: (brand: string) => string;
  consentAccept: string;
  consentReject: string;
  // Provider round trips
  oidcFailed: (provider: string) => string;
  oidcMicrosoftFailed: string;
  errors: Readonly<Record<string, string>>;
}

export const LOGIN_STRINGS_EN: LoginStrings = {
  signInTitle: (brand) => `Sign in to ${brand}`,
  emailLabel: `Email address`,
  emailHint: `New here? Enter your email and we will create your account once you confirm it.`,
  continueEmail: `Continue with email`,
  sendingCode: `Sending a code`,
  or: `or`,
  usePasskey: `Use a passkey`,
  continueGoogle: `Continue with Google`,
  codeTitle: `Check your email`,
  codeBody: (email) => `We sent an 8-digit code to ${email}. It expires in 10 minutes. You can also open the link in the email.`,
  codeLabel: `8-digit code`,
  signInButton: `Sign in`,
  signingIn: `Signing in`,
  resend: `Send a new code`,
  resendWait: (n) => `Send a new code (${n} s)`,
  changeEmail: `Use a different email`,
  successTitle: `You are signed in.`,
  successBody: (brand) => `Taking you to ${brand}.`,
  frozen: `Email sign-in is paused for this address. Use a passkey or Google, or try again tomorrow.`,
  rateLimitedIn: (n) => `Too many attempts. Try again in ${n} seconds.`,
  rateLimited: `Too many attempts. Try again later.`,
  outage: `Sign-in is temporarily unavailable. Try again in a moment. A passkey or Google may still work.`,
  linkLoading: `Checking your link.`,
  linkTitle: `Finish signing in`,
  linkBody: (brand, masked) => `Someone asked to sign in to ${brand} with ${masked}.`,
  linkRequested: `Requested`,
  linkCountry: `Country`,
  linkBrowser: `Browser`,
  linkUnknown: `Unknown`,
  linkQuestion: `Was this you?`,
  linkYes: `Yes, sign me in`,
  linkNotYou: `If this was not you, close this page. Nothing happens until you continue.`,
  linkInvalid: `That link is not valid. Request a new one.`,
  linkBack: `Back to sign in`,
  stepTitle: `Confirm it is you`,
  stepBody: `This action needs a fresh check.`,
  stepPasskey: `Use your passkey`,
  stepEmail: `Email me a code`,
  stepCancel: `Cancel`,
  accountTitle: `Account security`,
  passkeysTitle: `Passkeys`,
  passkeysEmpty: `No passkeys yet. A passkey signs you in with your fingerprint, face or screen lock.`,
  passkeyAdd: `Add a passkey`,
  passkeyRename: `Rename`,
  passkeyRemove: `Remove`,
  passkeyNew: `New name`,
  save: `Save`,
  googleTitle: `Google`,
  googleLinked: (email) => `Linked to ${email}.`,
  googleNot: `Not linked. Signing in with Google links it automatically when the email address matches.`,
  googleUnlink: `Unlink Google`,
  devicesTitle: `Signed-in devices`,
  deviceBrowser: `Browser`,
  deviceCountry: `Country`,
  deviceSignedIn: `Signed in`,
  deviceActive: `Last active`,
  deviceThis: `This device`,
  deviceSignOut: `Sign out`,
  signOutOthers: `Sign out other devices`,
  signOutEverywhere: `Sign out everywhere`,
  emailTitle: `Email address`,
  emailChange: `Change email address`,
  emailNew: `New email address`,
  emailPending: (masked) => `A change to ${masked} is waiting for confirmation.`,
  dataTitle: `Your data`,
  dataExport: `Download your data`,
  deleteOpen: `Delete account`,
  deleteTitle: `Delete your account?`,
  deleteBody: `This signs you out everywhere, removes you from your organisations and erases your email address after 30 days. This cannot be undone.`,
  deleteConfirm: `Delete account`,
  offerTitle: `Sign in faster next time`,
  offerBody: `Add a passkey and use your fingerprint, face or screen lock instead of waiting for an email.`,
  offerEnrol: `Add a passkey`,
  offerDismiss: `Not now`,
  cancelled: `Passkey cancelled.`,
  passkeyFailed: `The passkey could not be used.`,
  signInLead: `Welcome back. Choose how you want to sign in.`,
  signUpTitle: (brand) => `Create your ${brand} account`,
  signUpLead: `Your account is created when you confirm your email address.`,
  passwordLabel: `Password`,
  passwordConfirmLabel: `Repeat the password`,
  passwordHint: (min) => `At least ${min} characters. Use a phrase you will remember; there are no other rules.`,
  passwordForgot: `Forgot your password?`,
  signUpButton: `Create account`,
  creatingAccount: `Creating your account`,
  codeInstead: `Email me a sign-in code instead`,
  signUpCodeInstead: `Sign up with an email code instead`,
  continueMicrosoft: `Continue with Microsoft`,
  rememberLabel: `Stay signed in`,
  moreOptions: `More options`,
  helpSigningIn: `Need help signing in?`,
  helpSigningUp: `Need help creating an account?`,
  legalLoginAgree: `By continuing you agree to the`,
  legalSignUpAgree: `By creating an account you agree to the`,
  legalReadPrivacy: `Read the`,
  legalAnd: `and the`,
  termsLabel: `Terms of Service`,
  privacyLabel: `Privacy Policy`,
  newHere: `New here?`,
  createAccountLink: `Create an account`,
  haveAccount: `Already have an account?`,
  signInLink: `Sign in`,
  noConfirmationLink: `Did not get the confirmation email?`,
  resendConfirmationLink: `Send it again`,
  confirmCodeTitle: `Confirm your email address`,
  confirmCodeBody: (email) => `We sent a confirmation code to ${email}. It expires in 10 minutes. You can also open the link in the email, in this browser.`,
  confirmButton: `Confirm and continue`,
  invitedOnlyTitle: `Sign-ups are by invitation`,
  invitedOnlyBody: `This product is not open to new accounts yet. If you were invited, open the link in your invitation email.`,
  secondFactorTitle: `Two-step verification`,
  secondFactorBody: `Enter the 6-digit code from your authenticator app.`,
  secondFactorLabel: `6-digit code`,
  secondFactorSubmit: `Verify`,
  secondFactorVerifying: `Verifying`,
  useRecoveryCode: `Use a recovery code`,
  useAuthenticator: `Use the authenticator app`,
  recoveryLabel: `Recovery code`,
  recoveryBody: `Enter one of the recovery codes you saved. Each one works once.`,
  resendConfirmation: `Send the confirmation again`,
  confirmationSent: `We sent the confirmation again. Check your inbox.`,
  passwordBreached: `This password has appeared in a data breach. Choose another one.`,
  passwordSignInBreached: `This password has appeared in a data breach, so it cannot be used to sign in. Reset it to continue.`,
  passwordTooShort: (min) => `Use at least ${min} characters.`,
  passwordTooLong: `That password is too long.`,
  passwordMismatch: `The two passwords do not match.`,
  resetLink: `Reset your password`,
  activateTitle: `Confirm your email address`,
  activateBody: `Enter your email address and we will send the confirmation again.`,
  activateSend: `Send the confirmation`,
  activateSending: `Sending`,
  activateSentTitle: `Check your inbox`,
  activateSentBody: `If that address is waiting for confirmation, we sent a new message. Open the link in it in the same browser where you signed up.`,
  activateResend: `Send it again`,
  activateResendWait: (n) => `Send it again (${n} s)`,
  activatedTitle: `Your email address is confirmed`,
  activatedBody: `You can sign in now.`,
  goToLogin: `Go to Login`,
  forgotTitle: `Reset your password`,
  forgotBody: `Enter your email address and we will send you a link to choose a new password.`,
  forgotSend: `Send the reset link`,
  forgotSentTitle: `Check your inbox`,
  forgotSentBody: `If that address has an account, we sent an email with a link to reset the password. The link works for 20 minutes.`,
  backToLogin: `Back to sign in`,
  resetTitle: `Choose a new password`,
  resetBody: `Every device is signed out once the password is changed.`,
  resetNewLabel: `New password`,
  resetRepeatLabel: `Repeat the new password`,
  resetSubmit: `Change the password`,
  resetSaving: `Changing the password`,
  resetDoneTitle: `Your password was changed`,
  resetDoneBody: `Every device was signed out. Sign in with the new password.`,
  resetTokenInvalid: `This link has expired or was already used. Request a new one.`,
  resetRequestNew: `Request a new link`,
  activateLinkTitle: `Confirm your email address`,
  activateLinkBody: (brand, masked) => `Confirm ${masked} to finish creating your ${brand} account.`,
  activateLinkQuestion: `Did you just create this account?`,
  activateLinkYes: `Yes, confirm my email`,
  activateLinkNotYou: `If this was not you, close this page. Nothing happens until you continue.`,
  resetLinkLoading: `Checking your link.`,
  passwordTitle: `Password`,
  passwordSetText: `This account has a password.`,
  passwordNotSetText: `This account has no password yet. You sign in with an email code, a passkey or a provider.`,
  passwordChangeByEmail: `Email me a link to change it`,
  passwordSetByEmail: `Email me a link to set one`,
  passwordLinkSent: `We sent the link to your email address.`,
  microsoftTitle: `Microsoft`,
  microsoftLinked: (email) => `Linked to ${email}.`,
  microsoftNot: `Not linked. Link it here once, then you can sign in with it.`,
  microsoftLink: `Link Microsoft`,
  microsoftUnlink: `Unlink Microsoft`,
  totpTitle: `Two-step verification`,
  totpOff: `Off. Add an authenticator app for a second check when you sign in.`,
  totpOn: (codesLeft) => `On. ${codesLeft} recovery codes left.`,
  totpEnable: `Turn on`,
  totpDisable: `Turn off`,
  totpSetupBody: `Add this key to your authenticator app, then enter the 6-digit code it shows.`,
  totpSecretLabel: `Setup key`,
  totpOpenApp: `Open in your authenticator app`,
  totpConfirmLabel: `6-digit code`,
  totpConfirm: `Confirm and turn on`,
  recoveryTitle: `Your recovery codes`,
  recoverySaveBody: `Save these codes somewhere safe. Each one works once, and they are not shown again.`,
  recoverySaved: `I saved these codes`,
  recoveryRegenerate: `Get new recovery codes`,
  consentTitle: `Cookies`,
  consentBody: (brand) => `${brand} uses only the cookies it needs to keep you signed in and to remember your choices. It sets no advertising or tracking cookies.`,
  consentAccept: `Accept`,
  consentReject: `Reject`,
  oidcFailed: (provider) => `${provider} sign-in did not complete. Try again or use another method.`,
  oidcMicrosoftFailed: `Microsoft sign-in did not complete. If Microsoft is not linked to an account yet, sign in another way and link it on your account security page.`,
  errors: {},
};
