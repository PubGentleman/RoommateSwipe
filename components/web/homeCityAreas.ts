/** Home page city area strip, generated from constants/cityAreas.ts. */
import { cityAreaPath, getCityMarket } from '../../constants/cityAreas';

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));

export const HOME_CITY_AREAS_CSS = `
.rh-home .areas-strip {display:grid;grid-template-columns:repeat(var(--areas,5),minmax(0,1fr));gap:20px;margin-top:40px}
.rh-home .area-card {display:flex;flex-direction:column;background:var(--surface);border-radius:18px;overflow:hidden;box-shadow:var(--sh-sm);transition:transform .15s ease}
.rh-home .area-card:hover {transform:translateY(-2px)}
.rh-home .area-card:focus-visible {outline:3px solid var(--coral);outline-offset:3px}
.rh-home .area-card img {width:100%;aspect-ratio:4/5;object-fit:cover;background:var(--canvas)}
.rh-home .area-body {padding:16px 16px 18px}
.rh-home .area-body h3 {font-size:18px;font-weight:800;line-height:1.25}
.rh-home .area-body p {margin-top:6px;font-size:14px;line-height:1.45;color:var(--ink2)}
.rh-home .areas-more {display:flex;justify-content:center;margin-top:28px}
.rh-home .areas-more a {min-height:44px}
.rh-home .foot-areas {display:flex;flex-wrap:wrap;align-items:center;gap:4px;margin:12px 0}
.rh-home .foot-areas span {font-size:14px;font-weight:700;margin-right:8px}
.rh-home .foot-areas a {display:inline-flex;align-items:center;min-height:44px;padding:0 10px;font-size:14px;font-weight:600;color:var(--ink2)}
@media (min-width: 768px) and (max-width: 1023px) {
  .rh-home .nav {gap:0;margin-left:0}
  .rh-home .nav a {padding:10px 8px;white-space:nowrap}
  .rh-home .login {white-space:nowrap}
}
@media (max-width: 1023px) {
  .rh-home .areas-strip {display:flex;overflow-x:auto;scroll-snap-type:x mandatory;gap:14px;margin-top:28px;padding:4px 2px 16px;scrollbar-width:none}
  .rh-home .areas-strip::-webkit-scrollbar {display:none}
  .rh-home .area-card {flex:0 0 220px;scroll-snap-align:start}
  .rh-home .area-card img {aspect-ratio:4/3}
}
`;

export function withHomeCityAreas(html: string, photoUri: (asset: string) => string): string {
  const city = getCityMarket();
  const hub = cityAreaPath();
  const navLink = `<a href="${hub}">${esc(city.areaTermPlural)}</a>`;
  const cards = city.areas.map((a) =>
    `<a class="area-card" href="${cityAreaPath(a.slug)}" aria-label="${esc(a.name)} ${esc(city.areaTerm.toLowerCase())} guide">` +
    `<img src="${esc(photoUri(a.photo.asset))}" alt="${esc(a.photo.alt)}" loading="lazy" decoding="async">` +
    `<div class="area-body"><h3>${esc(a.name)}</h3><p>${esc(a.tagline)}</p></div></a>`).join('');
  const section = `<section class="section" id="areas" data-city-areas><div class="wrap">` +
    `<div class="sec-head"><span class="sec-kicker">${esc(city.cityShortName)} ${esc(city.areaTermPlural)}</span><h2>${esc(city.hubTitle)}.</h2></div>` +
    `<div class="areas-strip" style="--areas:${Math.min(5, city.areas.length)}">${cards}</div>` +
    `<div class="areas-more"><a class="link-quiet" href="${hub}">See the full ${esc(city.areaTermPlural.toLowerCase())} guide →</a></div>` +
    `</div></section>`;
  const foot = `<nav class="foot-areas" aria-label="${esc(city.areaTermPlural)}"><span>${esc(city.areaTermPlural)}</span>` +
    city.areas.map((a) => `<a href="${cityAreaPath(a.slug)}">${esc(a.name)}</a>`).join('') + `</nav>`;
  return html
    .split('<a href="/pricing">Pricing</a><a href="/about">About</a>').join(navLink + '<a href="/pricing">Pricing</a><a href="/about">About</a>')
    .split('<a href="/pricing">Pricing</a>\n<a href="/about">About</a>').join(navLink + '\n<a href="/pricing">Pricing</a>\n<a href="/about">About</a>')
    .replace('<section class="section final-sec">', section + '<section class="section final-sec">')
    .replace('<p class="foot-legal">', foot + '<p class="foot-legal">');
}
