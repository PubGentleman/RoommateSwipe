# static-pages (not part of the web build)

These were in `public/`, which Expo copies verbatim into `dist/`. For the preview they are excluded
(Errol, Nov 30 2026): `admin/` (an admin login page with the production Supabase URL) and five
standalone HTML pages (landing, privacy, roommate-profile, support, terms). They are kept here unchanged so
nothing is lost; move a file back into `public/` to publish it again.

`public/` now holds only `index.html` (the Expo web HTML template), `_headers` (noindex etc.) and
`_redirects` (comments only, no catch-all).
