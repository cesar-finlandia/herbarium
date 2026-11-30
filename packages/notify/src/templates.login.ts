// @fp/notify login templates - the sixteen mails of the login module (LOGIN-NTF-01 and the password lifecycle), English, version 1
export const LOGIN_TEMPLATE_IDS = [
  'login_code',
  'login_invite',
  'login_new_session',
  'login_passkey_added',
  'login_passkey_removed',
  'login_email_changed_old',
  'login_email_changed_new',
  'login_provider_linked',
  'login_signed_out_everywhere',
  'login_account_deleted',
  'login_email_frozen',
  'login_operator_recovery_pending',
  'login_activation',
  'login_password_reset',
  'login_password_changed',
  'login_totp_changed',
] as const;
export type LoginTemplateId = (typeof LOGIN_TEMPLATE_IDS)[number];

export interface TemplateEntry {
  version: number;
  requiredVars: string[];
  subjectTmpl: string;
  htmlTmpl: string;
  textTmpl: string;
  category: string;
}

export const LOGIN_TEMPLATE_REGISTRY: Record<LoginTemplateId, TemplateEntry> = {
  login_code: {
    version: 1,
    requiredVars: ['brandName', 'code', 'expiresMinutes', 'link', 'linkExpiresMinutes'],
    subjectTmpl: 'Your ${brandName} sign-in',
    htmlTmpl:
      '<div><p>Your ${brandName} sign-in code is <strong>${code}</strong>. It expires in ${expiresMinutes} minutes.</p><p>Or open this link: <a href="${link}">${link}</a> (it expires in ${linkExpiresMinutes} minutes).</p><p>Not you? Ignore this email; nothing happens unless the code or link is used.</p></div>',
    textTmpl:
      'Your ${brandName} sign-in code is ${code}. It expires in ${expiresMinutes} minutes.\nOr open this link: ${link} (it expires in ${linkExpiresMinutes} minutes).\nNot you? Ignore this email; nothing happens unless the code or link is used.',
    category: 'security',
  },
  login_invite: {
    version: 1,
    requiredVars: ['brandName', 'inviterName', 'tenantName', 'link', 'expiresDays'],
    subjectTmpl: 'You are invited to ${tenantName} on ${brandName}',
    htmlTmpl:
      '<div><p>${inviterName} invited you to ${tenantName} on ${brandName}.</p><p>Open this link to accept: <a href="${link}">${link}</a> (it expires in ${expiresDays} days).</p><p>Not you? Ignore this email; nothing happens unless the code or link is used.</p></div>',
    textTmpl:
      '${inviterName} invited you to ${tenantName} on ${brandName}.\nOpen this link to accept: ${link} (it expires in ${expiresDays} days).\nNot you? Ignore this email; nothing happens unless the code or link is used.',
    category: 'security',
  },
  login_new_session: {
    version: 1,
    requiredVars: ['brandName', 'time', 'country', 'browser', 'supportUrl'],
    subjectTmpl: 'New sign-in to your ${brandName} account',
    htmlTmpl:
      '<div><p>A new sign-in to your ${brandName} account was made.</p><p>Time: ${time}. Country: ${country}. Browser: ${browser}.</p><p>If this was not you, sign in and review your account security page, or contact ${supportUrl}.</p></div>',
    textTmpl:
      'A new sign-in to your ${brandName} account was made.\nTime: ${time}. Country: ${country}. Browser: ${browser}.\nIf this was not you, sign in and review your account security page, or contact ${supportUrl}.',
    category: 'security',
  },
  login_passkey_added: {
    version: 1,
    requiredVars: ['brandName', 'passkeyName', 'time', 'country', 'browser', 'supportUrl'],
    subjectTmpl: 'A passkey was added to your ${brandName} account',
    htmlTmpl:
      '<div><p>The passkey ${passkeyName} was added to your ${brandName} account.</p><p>Time: ${time}. Country: ${country}. Browser: ${browser}.</p><p>If this was not you, sign in and review your account security page, or contact ${supportUrl}.</p></div>',
    textTmpl:
      'The passkey ${passkeyName} was added to your ${brandName} account.\nTime: ${time}. Country: ${country}. Browser: ${browser}.\nIf this was not you, sign in and review your account security page, or contact ${supportUrl}.',
    category: 'security',
  },
  login_passkey_removed: {
    version: 1,
    requiredVars: ['brandName', 'passkeyName', 'time', 'country', 'browser', 'supportUrl'],
    subjectTmpl: 'A passkey was removed from your ${brandName} account',
    htmlTmpl:
      '<div><p>The passkey ${passkeyName} was removed from your ${brandName} account.</p><p>Time: ${time}. Country: ${country}. Browser: ${browser}.</p><p>If this was not you, sign in and review your account security page, or contact ${supportUrl}.</p></div>',
    textTmpl:
      'The passkey ${passkeyName} was removed from your ${brandName} account.\nTime: ${time}. Country: ${country}. Browser: ${browser}.\nIf this was not you, sign in and review your account security page, or contact ${supportUrl}.',
    category: 'security',
  },
  login_email_changed_old: {
    version: 1,
    requiredVars: ['brandName', 'newEmail', 'time', 'country', 'browser', 'supportUrl'],
    subjectTmpl: 'Your ${brandName} email address was changed',
    htmlTmpl:
      '<div><p>The email address of your ${brandName} account was changed to ${newEmail}. This address no longer signs in to the account.</p><p>Time: ${time}. Country: ${country}. Browser: ${browser}.</p><p>If this was not you, sign in and review your account security page, or contact ${supportUrl}.</p></div>',
    textTmpl:
      'The email address of your ${brandName} account was changed to ${newEmail}. This address no longer signs in to the account.\nTime: ${time}. Country: ${country}. Browser: ${browser}.\nIf this was not you, sign in and review your account security page, or contact ${supportUrl}.',
    category: 'security',
  },
  login_email_changed_new: {
    version: 1,
    requiredVars: ['brandName', 'time', 'country', 'browser'],
    subjectTmpl: 'This email address now signs in to ${brandName}',
    htmlTmpl:
      '<div><p>This email address is now the sign-in address of a ${brandName} account.</p><p>Time: ${time}. Country: ${country}. Browser: ${browser}.</p><p>If you did not expect this, ignore this email.</p></div>',
    textTmpl:
      'This email address is now the sign-in address of a ${brandName} account.\nTime: ${time}. Country: ${country}. Browser: ${browser}.\nIf you did not expect this, ignore this email.',
    category: 'security',
  },
  login_provider_linked: {
    version: 1,
    requiredVars: ['brandName', 'providerName', 'time', 'country', 'browser', 'supportUrl'],
    subjectTmpl: '${providerName} was linked to your ${brandName} account',
    htmlTmpl:
      '<div><p>${providerName} sign-in was linked to your ${brandName} account because it uses this verified email address.</p><p>Time: ${time}. Country: ${country}. Browser: ${browser}.</p><p>If this was not you, sign in and review your account security page, or contact ${supportUrl}.</p></div>',
    textTmpl:
      '${providerName} sign-in was linked to your ${brandName} account because it uses this verified email address.\nTime: ${time}. Country: ${country}. Browser: ${browser}.\nIf this was not you, sign in and review your account security page, or contact ${supportUrl}.',
    category: 'security',
  },
  login_signed_out_everywhere: {
    version: 1,
    requiredVars: ['brandName', 'time', 'country', 'browser', 'supportUrl'],
    subjectTmpl: 'You were signed out of ${brandName} everywhere',
    htmlTmpl:
      '<div><p>Every session of your ${brandName} account was ended.</p><p>Time: ${time}. Country: ${country}. Browser: ${browser}.</p><p>If this was not you, sign in and review your account security page, or contact ${supportUrl}.</p></div>',
    textTmpl:
      'Every session of your ${brandName} account was ended.\nTime: ${time}. Country: ${country}. Browser: ${browser}.\nIf this was not you, sign in and review your account security page, or contact ${supportUrl}.',
    category: 'security',
  },
  login_account_deleted: {
    version: 1,
    requiredVars: ['brandName', 'time', 'country', 'browser', 'erasureDays'],
    subjectTmpl: 'Your ${brandName} account was deleted',
    htmlTmpl:
      '<div><p>Your ${brandName} account was deleted. Your email address is erased in ${erasureDays} days.</p><p>Time: ${time}. Country: ${country}. Browser: ${browser}.</p><p>If you did not do this, contact support at once.</p></div>',
    textTmpl:
      'Your ${brandName} account was deleted. Your email address is erased in ${erasureDays} days.\nTime: ${time}. Country: ${country}. Browser: ${browser}.\nIf you did not do this, contact support at once.',
    category: 'security',
  },
  login_email_frozen: {
    version: 1,
    requiredVars: ['brandName', 'hours', 'supportUrl'],
    subjectTmpl: 'Email sign-in is paused on your ${brandName} account',
    htmlTmpl:
      '<div><p>There were too many wrong codes for your address, so email sign-in is paused for ${hours} hours. Passkey and Google sign-in still work.</p><p>If this was not you, sign in and review your account security page, or contact ${supportUrl}.</p></div>',
    textTmpl:
      'There were too many wrong codes for your address, so email sign-in is paused for ${hours} hours. Passkey and Google sign-in still work.\nIf this was not you, sign in and review your account security page, or contact ${supportUrl}.',
    category: 'security',
  },
  login_operator_recovery_pending: {
    version: 1,
    requiredVars: ['brandName', 'newEmail', 'applyAt', 'cancelLink', 'supportUrl'],
    subjectTmpl: 'A request to change your ${brandName} email address',
    htmlTmpl:
      '<div><p>Support started a recovery that moves your ${brandName} account to ${newEmail}. It applies at ${applyAt}.</p><p>If you did not ask for this, cancel it now: <a href="${cancelLink}">${cancelLink}</a></p><p>If this was not you, sign in and review your account security page, or contact ${supportUrl}.</p></div>',
    textTmpl:
      'Support started a recovery that moves your ${brandName} account to ${newEmail}. It applies at ${applyAt}.\nIf you did not ask for this, cancel it now: ${cancelLink}\nIf this was not you, sign in and review your account security page, or contact ${supportUrl}.',
    category: 'security',
  },
  login_activation: {
    version: 1,
    requiredVars: ['brandName', 'code', 'expiresMinutes', 'link', 'linkExpiresMinutes'],
    subjectTmpl: 'Confirm your email address for ${brandName}',
    htmlTmpl:
      '<div><p>Confirm your email address to finish creating your ${brandName} account. Your confirmation code is <strong>${code}</strong>. It expires in ${expiresMinutes} minutes.</p><p>Or open this link: <a href="${link}">${link}</a> (it expires in ${linkExpiresMinutes} minutes). Use the same browser where you signed up.</p><p>Did not create an account? Ignore this email; nothing happens unless the code or link is used.</p></div>',
    textTmpl:
      'Confirm your email address to finish creating your ${brandName} account. Your confirmation code is ${code}. It expires in ${expiresMinutes} minutes.\nOr open this link: ${link} (it expires in ${linkExpiresMinutes} minutes). Use the same browser where you signed up.\nDid not create an account? Ignore this email; nothing happens unless the code or link is used.',
    category: 'security',
  },
  login_password_reset: {
    version: 1,
    requiredVars: ['brandName', 'link', 'expiresMinutes'],
    subjectTmpl: 'Reset your ${brandName} password',
    htmlTmpl:
      '<div><p>Someone asked to reset the password of your ${brandName} account. Open this link to choose a new one: <a href="${link}">${link}</a> (it expires in ${expiresMinutes} minutes and works once).</p><p>Not you? Ignore this email; your password stays as it is.</p></div>',
    textTmpl:
      'Someone asked to reset the password of your ${brandName} account. Open this link to choose a new one: ${link} (it expires in ${expiresMinutes} minutes and works once).\nNot you? Ignore this email; your password stays as it is.',
    category: 'security',
  },
  login_password_changed: {
    version: 1,
    requiredVars: ['brandName', 'time', 'country', 'browser', 'supportUrl'],
    subjectTmpl: 'Your ${brandName} password was changed',
    htmlTmpl:
      '<div><p>The password of your ${brandName} account was changed and every signed-in device was signed out.</p><p>Time: ${time}. Country: ${country}. Browser: ${browser}.</p><p>If this was not you, reset your password again and review your account security page, or contact ${supportUrl}.</p></div>',
    textTmpl:
      'The password of your ${brandName} account was changed and every signed-in device was signed out.\nTime: ${time}. Country: ${country}. Browser: ${browser}.\nIf this was not you, reset your password again and review your account security page, or contact ${supportUrl}.',
    category: 'security',
  },
  login_totp_changed: {
    version: 1,
    requiredVars: ['brandName', 'change', 'time', 'country', 'browser', 'supportUrl'],
    subjectTmpl: 'Two-step verification changed on your ${brandName} account',
    htmlTmpl:
      '<div><p>${change} on your ${brandName} account.</p><p>Time: ${time}. Country: ${country}. Browser: ${browser}.</p><p>If this was not you, sign in and review your account security page, or contact ${supportUrl}.</p></div>',
    textTmpl:
      '${change} on your ${brandName} account.\nTime: ${time}. Country: ${country}. Browser: ${browser}.\nIf this was not you, sign in and review your account security page, or contact ${supportUrl}.',
    category: 'security',
  },
};
