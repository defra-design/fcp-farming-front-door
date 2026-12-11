# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

This is a GOV.UK Prototype Kit project for **DEFRA's FCP (Future Farming and Countryside Programme) Single Front Door** service. It is a design prototype (not production code) used for user research and testing of farming grant/payment service journeys.

The service name is "Single front door" — a unified portal for farmers to manage business details, payments, claims, and applications across multiple DEFRA schemes.

## Commands

- **Run dev server:** `npm run dev` (starts on localhost:3000 with live reload)
- **Start server:** `npm start`

There are no test suites, linters, or build steps — this is a GOV.UK Prototype Kit project.

## Architecture

### Versioned Prototypes

The prototype uses a versioning pattern where each design iteration lives in its own folder:

- **Routes:** `app/routes/<version>/routes.js` — each version exports a function `(router, _myData)` that registers Express routes under a `/<version>/` URL prefix
- **Views:** `app/views/<version>/` — Nunjucks templates for that version
- Main router (`app/routes.js`) wires all versions together, passing a deep-cloned `_myData` object to each

Active versions (as wired up in `app/routes.js`): `v6`–`v11`, `v14`, `v15-DAL`, `v16`, `v18/1.0`, `v18/1.1`, `v18/1.2`, `v18/1.3`, `v18/1.3.1`, `v18/1.3.2`, `v18/ur-1`, `MVP`, `MVP-integration`, `AHWP`, `AHWP-v2`, `IAHW`

`v18` nests its iterations one level deeper (`app/routes/v18/1.0/routes.js`, views in `app/views/v18/1.0/`), so its URL prefix is `/v18/1.0/`. Because the kit's auto-routing 404s on URLs containing a dot, each `v18` sub-version registers a catch-all render route in its own `routes.js`.

`v18/1.3` holds `view-land`, `view-land-parcel` and `view-land-parcel-dates-list` (with its base `_compare-single-map.html`). Parcels with history from the RPA data snapshot open the dates list; the others open the API-only `view-land-parcel`. Build the history files with `node scripts/parcel-snapshot/generate.js --outputs <dir> --adjacent <dir>`. They go to `app/assets/data/snapshot-112965195/`, which is committed (the data provider cleared it for publication); without them every parcel shows no history. Tests: `node --test scripts/parcel-snapshot/*.test.js`. Two copies of `@defra/interactive-map` are installed side by side: `0.0.22-alpha` under its own name (1.0 and 1.1 map pages) and `0.0.52-alpha` under the npm alias `@defra/interactive-map-v52`, served at `/plugin-assets/%40defra%2Finteractive-map-v52/...`. 1.2 and 1.3 map pages use that path and `layouts/map-fullscreen-v52.html`; the draw-plugin Measure tool is on both `view-land-parcel` pages and on the 1.2 single-map compare pages (via `_compare-single-map.html`). 1.3 keeps its SBI in `req.session.sbiV18_13` (default `112965195`, `?sbi=` overrides) rather than `myData.sbi`, because `req.session.myData` is shared across versions.

`v18/1.3.1` is a copy of 1.3 for comparing any two dates of a parcel: `view-land-parcel-compare-dates` replaces the dates list, with a default Current tab and a Historical tab that shows one ticked date, or compares two and fades between them on one map. The map follows the open tab. Its `_compare-single-map.html` uses the "current" slot for the live version or later date and the "previous" slot for the earlier date (`loadComparedPair`). `?fill=pattern` (and `?fill=solid` to switch back, remembered in sessionStorage) draws 1.3.1 land covers as coloured patterns on a transparent background instead of solid fills; the patterns and their Satellite/light-map colour pairs live in `app/assets/javascripts/map/land-cover-fill.js`.

`v18/1.3.2` is a copy of 1.3.1 that adds a Splits and merges table to the Historical tab, listing where land moved to or came from, with a layer on the map for each (Land now in another parcel, Land added from another parcel, and This parcel after the change). `scripts/parcel-snapshot/generate.js` writes a `lineage` key in the manifest and a `lineage-<ngc>.json` file per parcel, dropping links under 0.01 ha and counting a reference change only when 99% of both versions' areas overlap; the map pieces are intersections with the parcel's own versions and carry no labels. The `sbi`, `history` and `dateVersions` manifest keys that 1.3 and 1.3.1 read are unchanged.

`v18/ur-1` is a user research build of 1.3's `view-land` and `view-land-parcel` with the parcel history removed (Measure tool and the map ↔ Land covers / Hedgerows tables only). Start at `/v18/ur-1/demo-start`, which takes the participant's SBI and business name by POST and keeps them in `req.session.urV18`, so the SBI never appears in a URL. The login is temporarily off (`LOGIN_ON = false` in `app/routes/v18/ur-1/routes.js`): every visit uses the default SBI `107093009`, and demo-start and Sign out go to `view-land`. Because sessions are recorded, the sub-header shows a made-up SBI (`123456789`, set via `_sbiDisplay`) while the real one drives the WFS requests. Its `view-land` has no Selected table (`dataPanelHideSelected`): selecting a parcel on the map opens its `view-land-parcel` page. Both ur-1 map pages have a Help button on the map (`AppMap.helpPanel.addMapButton` in `help-panel.js`) that opens the page's help in the sidebar; there is no Help link in the sidebar (the help address is on a hidden `[data-help-panel]` element). `/v18/ur-1/error-states` (for the content designer and business analyst, not research; not linked from the journey) lists every error and empty state with a link that opens it on the real page: `?state=load-error|no-parcels|no-hedgerows|no-dates|no-os-tiles` and `?filter=` are read by `app/assets/javascripts/map/error-state-preview.js`, and `no-os-tiles` asks for `/os-*-style.json?tiles=off`, whose tiles come from `/os-maps-off/`, which always returns 503.

OS base maps: in 1.3, 1.3.1, 1.3.2 and ur-1, the Outdoor and Light base maps (map style ids `outdoor` and `positron`, kept because style-keyed colours use them) load `/os-outdoor-style.json` and `/os-light-style.json`, defined in `app/routes.js`. Those raster styles point at `/os-maps/<Outdoor_3857|Light_3857>/{z}/{x}/{y}.png`, a server proxy that fetches the OS Maps API (raster) with `OS_API_KEY` sent in a `key` header. The key comes from a git-ignored `.env` (loaded with `process.loadEnvFile`; see `.env.example`) and must never appear in a page, a style or the repo. With no key those tiles return 503. OS branding (https://docs.os.uk/os-apis/core-concepts/os-api-branding) comes from `app/assets/javascripts/map/os-branding.js`: `window.osMapBranding` is spread into the Outdoor and Light `mapStyles` entries and adds the full-colour OS logo (`app/assets/images/os/os-logo-maps.svg`, from github.com/OrdnanceSurvey/os-api-branding) plus the copyright statement with Terms and Report an error links, kept visible on mobile. The map shows a style's `logo` and `attribution` only while that style is on, so Satellite keeps only its Esri credit (OS says never to put its logo on satellite imagery). Satellite (`/satellite-style.json`) is unchanged, and 1.0–1.2 still use OpenFreeMap.

Not wired into the router: `app/routes/V15/` (note the capital V) and the `app/views/v1/` and `app/views/to-be/` view folders.

### Session Data Pattern (`_myData`)

Routes use a custom `req.session.myData` object instead of the kit's built-in `req.session.data` due to a known prototype kit bug where POST-set values aren't immediately available on re-rendered pages. The `_myData` defaults are defined at the top of `app/routes.js`.

Session defaults from `app/data/session-data-defaults.js` provide the kit's standard data (users, businesses, payments, messages, page lists) and configuration flags like `version`, `view` (ext/int), `release`, `startFrom`, and `includeValidation`.

### Key Data Files

`app/data/` contains mock data arrays (businesses, users, payments, messages, search results) that populate the prototype. These are imported and processed in `session-data-defaults.js`.

`app/data/v18-1-2-pages.js` is the single list of v18/1.2 land summary pages (name, URL, `live` or `parked`). The 1.2 index's What's new table and the 1.2 design history's page links are generated from it (exposed as `v18_12` by a middleware in `app/routes/v18/1.2/routes.js`), so add, rename or park 1.2 pages there. New design history pages start from `app/views/_templates/design-history.html` (one page per iteration, organised by decision); research rounds get their own page from `app/views/_templates/research-round.html` (e.g. `v18/_design-history/research-1-1.html`). `npm run check-links` (`scripts/check-design-history-links.js`) checks design history links on the running dev server and flags broken links and links to parked pages.

### Views & Layouts

- `app/views/layouts/` — Nunjucks layout templates (logged-in, GOV.UK start pages, RPS, vet visits, etc.)
- `app/views/_common/` — Shared partial templates (navigation bars, phase banners, sub-headers, design spec panels)
- Templates extend GOV.UK Prototype Kit layouts and use `govuk-frontend` / `hmrc-frontend` / `@ministryofjustice/frontend` component macros

### Page IDs (`ba05`, `int-bv01`, `ba05a`, `pd01-DAL`)

Every page carries a design-spec page ID — a stable handle for designers, developers and researchers to refer to a screen independently of its URL or file name. This is why the same ID recurs across version folders (`int-bv01` appears in 14 of them: same conceptual page, redesigned).

Anatomy:

```
int-  ba  05  a
 │    │   │   │
 │    │   │   └─ variant letter: same page, different content state
 │    │   └───── sequence number within that journey (01, 02, 03…)
 │    └───────── two-letter journey/section code
 └────────────── audience prefix: internal (Defra staff) view
```

- **`int-` prefix** — the internal/staff version of a page; no prefix means external (farmer). Maps directly to the `?view=ext|int` flag: templates set the ID conditionally (e.g. `app/views/v9/business-details-bank-check-uk-business.html` uses `ba05` under `data.view == "ext"` and `int-ba05` under `"int"`). Internal pages are usually mirrors of their external twin with staff-only additions such as the CRN field.
- **Section code** — the journey: `bd` business details, `du` document upload, `pd` personal details, `ba` bank account details, `sr` search (internal only), `mp` misc pages (cookies, accessibility, privacy), `se` service error pages (503/500/404), `bp` business pages (businesses list, business home), `bv` business overview, `cv` customer overview, `ma` my account home, `x` test page.
- **Number** — the step within that journey, often in change/check pairs (`pd02` full name change → `pd03` full name check; `ba02` country → `ba03` account type → `ba04` enter details → `ba05` check details).
- **Trailing letter** — a variant of the *same* design page, listed in the spec panel's `variants` array so you can jump between them. `ba05a`–`ba05d` are the four check-your-answers permutations (UK/business, UK/personal, European/business, European/personal), each a separate HTML file. `int-sr01a/b/c` are search by SBI / CRN / business name.
- **`-DAL` suffix** — alternative designs from the `v15-DAL` workstream (DAL interruptor + API redesign), e.g. `pd01-DAL`, `bd26-DAL`, `bd01-view-DAL` / `bd01-amend-DAL`.

Where they live:

- `app/data/page-list.js` is the canonical page inventory — each entry has `pageid`, `pagename`, `pageurl`, `pagedesc`.
- Each template sets a `_designSpecData` object (with `id`, `name`, `release`, `url`, `variants`, `errormessages`, `notes`) and `_showDesignSpec`.
- `app/views/_common/design-spec.html` and `design-spec-2.html` render the panel. If a template omits `pagedesc`/`pageurl`, the partial falls back to looking them up in the page list by matching `item.pageid == _designSpecData.id` — so keep IDs in sync with `page-list.js`.

### Custom Nunjucks Filters

`app/filters.js` defines `shortDate` and `toMonth` filters available in all templates.

### Query String Flags

Many pages respond to query parameters to toggle prototype states: `?r` resets session, `?business=<id>` selects a business, `?view=ext|int` switches external/internal user view, `?release=concept|b1|b2` changes release version.

## Pre-commit Hooks

A `detect-secrets` pre-commit hook runs via the Yelp/detect-secrets tool with baseline `.secrets.baseline`.
