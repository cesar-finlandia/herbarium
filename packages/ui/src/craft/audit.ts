// The rendered-page craft audit: imports nothing, evaluates in the page.
// Binds product-ui.spec.md section 9 (craft audit).
export const AUDIT_SOURCE = String.raw`(() => {
const R = (el) => el.getBoundingClientRect();
const vw = document.documentElement.clientWidth;
const fail = {};
fail.spill = [...document.querySelectorAll('body *')]
  .filter((el) => { const r = R(el); return r.width > 0 && (r.right > vw + 0.5 || r.left < -0.5); })
  .map((el) => String(el.className || el.tagName));
fail.clipped = [...document.querySelectorAll('button,[data-chip],.badge,[data-metric],h1,h2,h3,td,th,label')]
  .filter((el) => el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)
  .map((el) => el.textContent.trim().slice(0, 40));
fail.wrapped = [...document.querySelectorAll('[data-metric]')].filter((el) => el.getClientRects().length > 1).map((el) => el.textContent.trim());
fail.notTabular = [...document.querySelectorAll('[data-metric]')].filter((el) => !getComputedStyle(el).fontVariantNumeric.includes('tabular-nums')).map((el) => el.textContent.trim());
fail.flatSurface = [...document.querySelectorAll('[data-surface]')]
  .filter((el) => { const s = getComputedStyle(el); return s.borderStyle === 'none' && s.boxShadow === 'none'; })
  .map((el) => el.dataset.surface);
fail.brokenMessage = [...document.querySelectorAll('[data-message],[role="status"],[role="alert"]')]
  .map((el) => el.textContent.trim())
  .filter((t) => /(:\s*[.。]|\s\.\s*$|\bnone\b\s*[:.]|\bundefined\b|\bnull\b)/.test(t));
fail.help = [];
// A bare page (sign-in, legal text) declares data-bare-page: it has no app shell, so it owes neither an explainer nor tour anchors; every other check applies to it.
const bare = !!document.querySelector('[data-bare-page]');
if (!bare && !document.querySelector('[data-app-explainer]')) fail.help.push('explainer');
const helpForIds = new Set([...document.querySelectorAll('[data-help-for]')].map((el) => el.getAttribute('data-help-for')));
const dangling = [...document.querySelectorAll('[data-help-anchor]')]
  .map((el) => el.getAttribute('data-help-anchor'))
  .filter((id) => id && !helpForIds.has(id));
if (dangling.length) fail.help.push('help buttons: no button for ' + dangling.slice(0, 3).join(', '));
const buttonless = [...document.querySelectorAll('[data-result-region]')].filter((el) => !el.querySelector('.k-help-btn'));
if (buttonless.length) fail.help.push('help buttons: ' + buttonless.length + ' regions without a button');
if (!bare && !document.querySelector('[data-tutorial-step]')) fail.help.push('tour anchors');
const face = getComputedStyle(document.body).fontFamily;
fail.font = /^\s*(system-ui|-apple-system|sans-serif|serif)\s*(,|$)/.test(face) || document.fonts.status !== 'loaded' ? [face] : [];
const probe = document.createElement('i');
probe.style.color = 'var(--k-accent)';
document.body.appendChild(probe);
const accent = getComputedStyle(probe).color;
probe.remove();
const accentUses = [...document.querySelectorAll('body *')].filter((el) => {
  const s = getComputedStyle(el);
  return s.color === accent || s.backgroundColor === accent || s.borderTopColor === accent;
}).length;
fail.accent = accentUses >= 3 ? [] : ['accent used ' + accentUses + ' times'];
const t = document.querySelector('[data-theme-toggle]');
fail.toggle = [];
if (!t) fail.toggle.push('missing');
else {
  const r = R(t);
  if (t.getAttribute('role') !== 'switch') fail.toggle.push('role');
  if (!t.hasAttribute('aria-checked')) fail.toggle.push('aria-checked');
  if (!t.getAttribute('aria-label')) fail.toggle.push('aria-label');
  if (!t.querySelector('[data-icon="sun"]') || !t.querySelector('[data-icon="moon"]')) fail.toggle.push('icons');
  if (r.top + r.height / 2 > 72 || vw - (r.left + r.width / 2) > 160) fail.toggle.push('position');
  if (r.width < 44 || r.height < 32) fail.toggle.push('size');
}
const textOf = (el) => (el.childNodes.length && [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) ? el.textContent.trim() : '';
fail.caps = [...document.querySelectorAll('body *')]
  .filter((el) => !el.closest('abbr,[data-acronym]') && textOf(el) && (getComputedStyle(el).textTransform === 'uppercase' || /^[A-Z][A-Z\s]{3,}$/.test(textOf(el))))
  .map((el) => textOf(el).slice(0, 30));
fail.arrow = [...document.querySelectorAll('a,button')].filter((el) => /[→›»]\s*$/.test(el.textContent.trim())).map((el) => el.textContent.trim());
fail.dots = [...document.querySelectorAll('body *')].filter((el) => textOf(el).split(' · ').length > 2).map((el) => textOf(el).slice(0, 40));
fail.entrance = [...document.querySelectorAll('section,article,[data-surface]')]
  .filter((el) => getComputedStyle(el).animationName !== 'none').length > 1 ? ['entrance animations'] : [];
fail.helpGlyph = [...document.querySelectorAll('.k-help-btn')]
  .filter((b) => !b.querySelector('svg') || [...b.childNodes].some((n) => n.nodeType === 3 && (n.textContent || '').trim() !== ''))
  .map((b) => b.getAttribute('aria-label') || String(b.className));
fail.helpStray = [...document.querySelectorAll('[data-help-popover]')]
  .filter((p) => { const id = p.getAttribute('data-help-for'); return !id || !document.querySelector('.k-help-btn[data-help="' + id + '"]'); })
  .map((p) => p.getAttribute('data-help-for') || 'popover');
return fail;
})()`;
