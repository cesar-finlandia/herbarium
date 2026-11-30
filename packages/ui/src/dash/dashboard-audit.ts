// The rendered-page dashboard audit: imports nothing, evaluates in the page, after the craft audit.
// Binds specs/product-ui.spec.md section 12 as amended by specs/page-usability.spec.md PU5 (2026-11-18: a hero metric, three widget types, a chart
// and six icons are no longer required on a page; what is drawn must be well made) and specs/dashboard-quality.spec.md section 3.
// Run: pnpm product verify craft --url <base> --routes /dashboard,... --cookie <name>=<value>
//        --audit packages/ui/src/craft/audit.ts --audit packages/ui/src/dash/dashboard-audit.ts
// It prints `dashboard-audit: OK <n> checks`. The runner waits for [data-settled="true"] before evaluating and runs the
// dark-theme pass with prefers-reduced-motion: reduce, which is what the two motion checks below rely on.
export const DASHBOARD_AUDIT_SOURCE = String.raw`(() => {
const R = (el) => el.getBoundingClientRect();
const vw = document.documentElement.clientWidth;
const visible = (el) => { const r = R(el); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
const all = (sel) => [...document.querySelectorAll(sel)].filter(visible);
const lum = (c) => { const m = c.match(/[\d.]+/g).map(Number); const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]); };
const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const opaque = (c) => { const m = c.match(/[\d.]+/g); return m && (m.length < 4 || Number(m[3]) > 0.98); };
const parentBg = (el) => { for (let p = el.parentElement; p; p = p.parentElement) { const c = getComputedStyle(p).backgroundColor; if (opaque(c)) return c; } return 'rgb(255,255,255)'; };
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const fail = {};

// 1 settled: when the page draws widgets, the route says when they have finished entering. A page whose widgets are all
// filed at its foot or not drawn has no route root, and owes nothing (page-usability.spec.md PU5).
const routeRoots = [...document.querySelectorAll('[data-dashboard-route]')];
fail.settled = routeRoots.length === 0 || routeRoots.some((el) => el.getAttribute('data-settled') === 'true') ? [] : ['no [data-dashboard-route][data-settled="true"]'];

// 2 a hero metric is optional (page-usability.spec.md PU5): at most one, and large when it is there
const heroes = all('[data-hero-metric]');
fail.hero = [];
if (heroes.length > 1) fail.hero.push('hero metrics: ' + heroes.length + ' (at most 1)');
else if (heroes.length === 1) {
  const size = parseFloat(getComputedStyle(heroes[0]).fontSize);
  const need = vw >= 1024 ? 48 : 36;
  if (size < need) fail.hero.push('hero metric ' + size + 'px, need ' + need + 'px');
}

// 3 widget variety is not required: a page draws the widgets that help (page-usability.spec.md PU5)
fail.widgetTypes = [];

// 4 a page need not have a chart, and real data may have too few points to draw one: nothing is required here
fail.chart = [];

// 5 count-ups end on their value
const counts = all('[data-countup]');
fail.countup = [];
for (const el of counts) {
  const want = String(el.getAttribute('data-value') || '').replace(/[^0-9.-]/g, '');
  const got = el.textContent.replace(/[^0-9.-]/g, '');
  if (want !== '' && got !== want) fail.countup.push(el.textContent.trim() + ' != ' + el.getAttribute('data-value'));
}

// 6 icons: a page owes no number of them; every widget header carries one (check 9)
fail.icons = [];

// 7 no letter-in-a-box placeholders
fail.letterTiles = all('body *').filter((el) => {
  if (el.children.length > 0 || el.closest('button,a,[role="tab"],[data-metric],h1,h2,h3')) return false;
  const t = el.textContent.trim(); const r = R(el);
  return t.length === 1 && /\p{L}/u.test(t) && r.width >= 20 && r.width <= 80 && Math.abs(r.width - r.height) < 6 && getComputedStyle(el).backgroundColor !== 'rgba(0, 0, 0, 0)';
}).map((el) => el.className || el.tagName);

// 8 surfaces separate from what is under them
fail.separation = [];
for (const el of all('[data-surface]')) {
  const s = getComputedStyle(el);
  const r1 = ratio(s.backgroundColor, parentBg(el));
  const hasEdge = s.borderStyle !== 'none' && parseFloat(s.borderTopWidth) > 0 && opaque(s.borderTopColor) || s.boxShadow !== 'none';
  if (r1 < 1.06 || !hasEdge) fail.separation.push((el.getAttribute('data-surface') || 'surface') + ' ' + r1.toFixed(2) + (hasEdge ? '' : ' no edge'));
}

// 9 widgets are objects: header with an icon, not a bare list
fail.widgetHeads = all('[data-widget]').filter((w) => !w.querySelector('[data-widget-head] svg[data-icon-name]')).map((w) => w.getAttribute('data-widget'));

// 10 empty states carry art
fail.emptyArt = all('[data-empty]').filter((e) => !e.querySelector('[data-art]')).map((e) => (e.textContent || '').trim().slice(0, 30));

// 11 nothing is left loading
fail.skeleton = all('[data-skeleton]').length ? ['skeleton still shown after settled'] : [];

// 12 motion lives on data marks, never on containers
fail.containerMotion = all('section,article,[data-surface],[data-widget],[data-dashboard-route]').filter((el) => getComputedStyle(el).animationName !== 'none').map((el) => el.getAttribute('data-widget') || el.tagName);

// 13 after settled only a live pulse may still run; with reduced motion nothing runs at all
const running = document.getAnimations().filter((a) => a.playState === 'running' || a.playState === 'pending');
const stray = running.filter((a) => { const t = a.effect && a.effect.target; return reduced || !(t && t.closest && t.closest('[data-live]')); });
fail.motionAfterSettle = stray.length ? [stray.length + ' animations still running' + (reduced ? ' under reduced motion' : '')] : [];

// 14 the layout is a composition: with three widgets or more, at 1024 and wider they sit in at least two columns
if (vw >= 1024 && all('[data-widget]').length >= 3) {
  const lefts = new Set(all('[data-widget]').map((w) => Math.round(R(w).left / 8)));
  fail.columns = lefts.size >= 2 ? [] : ['all widgets share one left edge'];
}
return fail;
})()`;
