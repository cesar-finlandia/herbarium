// The rendered-page render audit: imports nothing, evaluates in the page, after the craft audit.
// Binds specs/rendered-quality.spec.md (RQ3). Run, for every route of the product:
//   pnpm product verify craft --url <base> --routes /a,/b,... --signin @<account file>
//     --audit packages/ui/src/craft/audit.ts --audit packages/ui/src/craft/render-audit.ts
// It prints `render-audit: OK <n> checks`.
//
// Why it exists: the craft audit proves a page has no overflow, no capitals and the product's accent; the dashboard audit proves widgets
// are present. Neither looked at the plain HTML elements of a page, so a page whose forms, tables, lists and links were drawn by the
// browser's own default stylesheet passed both (a settings page of the platform). This audit measures exactly that: it renders each
// element kind in a blank frame (the browser's default look) and fails every element of the page that still looks like it.
export const RENDER_AUDIT_SOURCE = String.raw`(() => {
const R = (el) => el.getBoundingClientRect();
const visible = (el) => { const r = R(el); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && s.opacity !== '0'; };
const all = (sel) => [...document.querySelectorAll(sel)].filter(visible);
const label = (el) => (el.getAttribute('aria-label') || el.id || el.name || el.textContent || el.tagName).toString().trim().slice(0, 32);
const fail = {};

// The browser's default look: a blank frame with no stylesheet, one element of each kind we compare against.
const frame = document.createElement('iframe');
frame.setAttribute('aria-hidden', 'true');
frame.style.cssText = 'position:fixed;left:-9999px;top:0;width:400px;height:300px;border:0;visibility:hidden';
document.body.appendChild(frame);
const fdoc = frame.contentDocument;
fdoc.open(); fdoc.write('<!doctype html><html><body></body></html>'); fdoc.close();
const fwin = frame.contentWindow;
const make = (tag, attrs) => { const e = fdoc.createElement(tag); for (const k in (attrs || {})) e.setAttribute(k, attrs[k]); fdoc.body.appendChild(e); return e; };
const ua = {
  text: make('input', { type: 'text' }), number: make('input', { type: 'number' }), select: make('select'), textarea: make('textarea'),
  button: make('button'), a: make('a', { href: '#x' }), td: null, ul: make('ul'),
};
const tbl = make('table'); tbl.innerHTML = '<tbody><tr><th>a</th><td>b</td></tr></tbody>'; ua.td = tbl.querySelector('td'); ua.th = tbl.querySelector('th');
const uaStyle = (el) => fwin.getComputedStyle(el);
const PROPS = ['borderTopLeftRadius', 'backgroundColor', 'borderTopColor', 'borderTopWidth', 'borderTopStyle', 'boxShadow', 'paddingTop', 'paddingLeft', 'fontFamily', 'fontSize'];
const sameCount = (el, ref) => { const a = getComputedStyle(el); const b = uaStyle(ref); return PROPS.filter((p) => a[p] === b[p]).length; };
const bodyFamily = getComputedStyle(document.body).fontFamily.split(',')[0].trim().replace(/['"]/g, '');
const firstFamily = (el) => getComputedStyle(el).fontFamily.split(',')[0].trim().replace(/['"]/g, '');

// 1 defaultControls: a text field, number field, select, textarea or button that still looks like the browser's own
const controls = all('input:not([type=checkbox]):not([type=radio]):not([type=hidden]):not([type=file]):not([type=range]):not([type=color]),select,textarea,button')
  .filter((el) => !el.closest('[data-render-exempt]'));
fail.defaultControls = controls.filter((el) => {
  const tag = el.tagName.toLowerCase();
  const type = (el.getAttribute('type') || 'text').toLowerCase();
  const ref = tag === 'select' ? ua.select : tag === 'textarea' ? ua.textarea : tag === 'button' ? ua.button : type === 'number' ? ua.number : ua.text;
  return sameCount(el, ref) >= 7;
}).map(label);

// 2 controlFont: a control uses the typeface of the text around it, not the browser's control font. It is compared with its parent
// (a product may set its face on a wrapper, not on body) and only when it shows text (an icon-only button has no face to get wrong).
const showsText = (el) => el.matches('input,select,textarea') || el.textContent.trim() !== '';
fail.controlFont = controls.filter((el) => showsText(el) && el.parentElement && firstFamily(el) !== firstFamily(el.parentElement)).map((el) => label(el) + ' (' + firstFamily(el) + ')');

// 3 defaultChecks: a checkbox or radio painted in the browser's own blue
fail.defaultChecks = all('input[type=checkbox],input[type=radio]')
  .filter((el) => !el.closest('[data-render-exempt]') && getComputedStyle(el).accentColor === 'auto' && getComputedStyle(el).appearance !== 'none')
  .map(label);

// 4 defaultTables: a table whose cells keep the browser's 1 px padding. (Row edges are not measured: the last row of a styled table, and a one-row table, legitimately have none.)
fail.defaultTables = all('table').filter((t) => {
  const cells = [...t.querySelectorAll('th,td')].filter(visible);
  return cells.length > 0 && cells.every((c) => getComputedStyle(c).paddingTop === uaStyle(ua.td).paddingTop);
}).map((t) => label(t.querySelector('caption') || t));

// 5 defaultLinks: a link in the browser's blue or visited purple
fail.defaultLinks = all('a[href]').filter((el) => /^rgb\(0, 0, 238\)$|^rgb\(85, 26, 139\)$|^rgb\(0, 0, 255\)$/.test(getComputedStyle(el).color)).map(label);

// 6 bulletLists: a list of links, buttons or fields drawn with bullets or numbers
fail.bulletLists = all('ul,ol').filter((l) => {
  const t = getComputedStyle(l).listStyleType;
  return t !== 'none' && !l.closest('[data-prose]') && [...l.children].some((li) => li.querySelector('a[href],button,input,select,textarea'));
}).map((l) => label(l));

// 7 nakedText: text that sits on the page ground with no card, panel, widget, table, fieldset, dialog or tinted well around it.
// The title and one intro line are allowed; anything more is "text dumped on the page".
const pageBg = getComputedStyle(document.body).backgroundColor;
const lum = (c) => { const m = (c.match(/[\d.]+/g) || [0, 0, 0]).map(Number); const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]); };
const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const isContainer = (el) => {
  if (el.matches('[data-surface],[data-widget],.k-surface,table,fieldset,details,dialog,[role=dialog],[data-container],nav,header,aside,footer,form[data-card]')) return true;
  const s = getComputedStyle(el);
  const edge = (s.borderTopStyle !== 'none' && parseFloat(s.borderTopWidth) > 0) || s.boxShadow !== 'none';
  const a = (s.backgroundColor.match(/[\d.]+/g) || []);
  const opaque = a.length < 4 || Number(a[3]) > 0.5;
  return edge || (opaque && s.backgroundColor !== pageBg && ratio(s.backgroundColor, pageBg) >= 1.04);
};
const inContainer = (el) => { for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) { if (isContainer(p)) return true; } return false; };
const textBlocks = all('main p,main label,main li,main dd,main dt,main span,main div,main td,[data-dashboard-route] p,[data-dashboard-route] label')
  .filter((el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 1))
  .filter((el) => !el.closest('h1,h2,h3,h4,h5,h6,button,a,[data-prose],[data-bare-page],[data-render-exempt],[role=status],[role=alert],[data-message],[data-chip]'))
  .filter((el) => !isContainer(el) && !inContainer(el)); // an element that draws its own box (a note, a callout) is its own container
const intro = textBlocks.length ? textBlocks[0] : null;
const naked = textBlocks.filter((el) => el !== intro);
fail.nakedText = naked.length > 1 ? naked.slice(0, 6).map((el) => el.textContent.trim().slice(0, 40)) : [];

// 8 stackedControls: label and control welded on one line with no gap (a label directly touching its field)
fail.weldedLabels = all('label').filter((l) => {
  const field = l.nextElementSibling && l.nextElementSibling.matches('input:not([type=checkbox]):not([type=radio]),select,textarea') ? l.nextElementSibling : null;
  if (!field || l.closest('[data-render-exempt]')) return false;
  const a = R(l), b = R(field);
  const sameRow = Math.abs((a.top + a.height / 2) - (b.top + b.height / 2)) < Math.max(a.height, b.height) * 0.6;
  return sameRow && b.left - a.right < 8;
}).map(label);

// 9 headingsDefault: h1 to h3 in the browser's serif or without any margin rhythm
fail.defaultHeadings = all('h1,h2,h3').filter((h) => /^(Times New Roman|Times|serif)$/.test(firstFamily(h))).map(label);

frame.remove();
return fail;
})()`;
