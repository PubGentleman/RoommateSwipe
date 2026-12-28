# Adding a new city guide

The area guide (`/boroughs` and `/boroughs/<slug>`), the Home area strip, the marketing nav and footer links, and area-filtered listing search all read from one registry: `constants/cityAreas.ts`. Do not hardcode city or area names in UI components.

## 1. Add the city to `constants/cityAreas.ts`

Add a new `CityMarketConfig` to `CITY_MARKETS`, for example `los_angeles` or `miami`:

- `listingCity` must match the city name used in `constants/launchCities.ts`.
- Pick the local wording for `areaTerm` / `areaTermPlural` (for example "Area" / "Areas") and `transitSystemLabel`.
- Fill `areas[]` with one `CityAreaConfig` per area: slug, name, tagline, summary, photo, center, transit lines, neighborhoods, housing styles, nearby spots with lat/lng, and SEO title and description.
- Add `matchNeighborhoods`, `aliases`, and `zipRanges` so "Browse <area> listings" finds the right listings.
- Keep copy objective: transit, architecture, parks, dining, and commute options only. No demographic, protected-class, or "safe/unsafe" language.

`DEFAULT_CITY_SLUG` chooses the market the UI shows. To show several cities at once, pass `citySlug` into `CityAreaGuide` and give each market its own route.

## 2. Add the photos

Put compressed JPGs in `assets/images/editorial/` and register each one in `components/cityAreas/cityAreaPhotos.ts`. The key must match `photo.asset` in the registry. Write descriptive alt text for every photo.

## 3. Routes and sitemap

- `scripts/apply-site-config.js` reads `routeBase` and every area `slug` from `constants/cityAreas.ts` and adds them to `sitemap.xml`.
- Page titles and descriptions come from `utils/webSeo.ts` automatically.
- If the new default market uses a different `routeBase`, update the matching paths in `App.tsx` and `utils/webRoutePaths.ts`. `tests/cityAreas1227.test.ts` fails if they drift apart.
- Run `npx vitest run` and check the new pages on desktop web, mobile web, iOS, and Android.
