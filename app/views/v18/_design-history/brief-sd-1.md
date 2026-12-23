# Brief: v18/sd-1, changes to your land (speculative design)

Handover for Claude Code, written 23 December 2026. Read this with `CLAUDE.md`. Where this brief and the code disagree, the code is right: say so and suggest a fix to the brief.

## What it is

One place where a farmer can tell the RPA about changes to their land. It is a speculative design for discussion and research, not production code. Nothing is sent anywhere.

Start at `/v18/sd-1/select-land`, or choose "Speculative design 1" on the v18 index.

| Step | Page |
|---|---|
| 1. Select land | `select-land` |
| 2. What do you want to do? | `describe`. View land opens `view-parcel`, which shows the parcel and goes back to `describe` |
| 3. The change | `change-land-cover`, `merge`, `split`, `boundary`, or `transfer` then `transfer-details` |
| 4. Check and send | `check` |
| Afterwards | `confirmation`, `track` |
| The other business accepts or declines a transfer | `respond` |

All 5 changes work from start to finish.

## Before you start

1. **None of `sd-1` is committed yet.** Run `git status`. Ask Karl whether to commit it as a baseline before changing anything, and do not commit or push unless he says so.
2. If he says yes, commit only these:
   - `app/views/v18/sd-1/`
   - `app/routes/v18/sd-1/`
   - `app/data/v18-sd-1-geometry.js` and `app/data/v18-sd-1-holding.js`
   - `app/assets/javascripts/map/land-change-map.js`, `split-polygon.js` and `boundary-points.js`
   - `app/routes.js` (one `require` line) and `app/views/v18/index.html` (the "Speculative designs" section)
   - this brief
3. **Leave Karl's other uncommitted work alone.** It is not part of `sd-1`: `CLAUDE.md`, `land-data-panel.js`, `_common/map/land-data-panel.html`, `ur-1/view-land.html`, `ur-1/help-view-land.html` and `_design-history/design-history-1-3.html`. Do not commit `.claude/settings.local.json` or anything in `node_modules`.

## Rules for the design

- Use GOV.UK Design System components and the Defra interactive map. MOJ and HMRC components are also allowed.
- Follow the GOV.UK style guide: plain English, sentence case, "select" not "click".
- Panel on the left, map on the right, to match `ur-1`.
- Small checkboxes and radios, each option in a 1px box (`_choice-styles.html`).
- Hint text about the questions stays on the page. Help with **using the map** goes in `help-land-changes.html` only.
- Never show land that is not linked to the farmer's SBI. The receiving business sees parcel IDs, land covers and areas, but no map.
- Real SBIs can be shown in `sd-1`. Pages show the SBI in use, with the made-up business name Agile Farm Ltd.
- Do not edit `ur-1` or any other version. `help-panel.js`, `map-fullscreen.js`, `os-branding.js`, `land-cover-colours.js` and `layouts/map-fullscreen-v52.html` are shared with them, so ask before changing those.
- Show Karl a mock-up or describe the change before building anything large.

## Where things are

| File | What it does |
|---|---|
| `app/routes/v18/sd-1/routes.js` | Every route, validation and the test data settings. `describeChange()` builds the rows and map for `check` and `track` |
| `app/data/v18-sd-1-holding.js` | Fetches parcels and land covers from the RPA and keeps a copy |
| `app/data/v18-sd-1-geometry.js` | Which parcels touch, merged outlines, split areas, and what moving a boundary does |
| `app/assets/javascripts/map/land-change-map.js` | The map on every page. Its options and functions are listed at the top |
| `app/assets/javascripts/map/split-polygon.js` | Cuts a parcel along a drawn line |
| `app/assets/javascripts/map/boundary-points.js` | Shows fewer points to drag, and puts the detail back afterwards |
| `app/views/v18/sd-1/_map-page.html` | The base for every page with a map. Sets `mapOptions`, `hasErrors` and `helpTopic` |
| `app/views/v18/sd-1/_date-question.html`, `_choice-styles.html`, `_header.html`, `_respond-link.html` | Shared parts |

To add a type of change: add it to `CHANGES` and `CHANGE_PAGES`, add GET and POST routes using `withChange()`, add a branch to `describeChange()`, and add its option to `describe.html`.

## Things that will catch you out

- **Answers are kept in server memory**, under the cookie `v18-sd-1`, not in the kit's session. The kit's session files can be lost when a map page makes several requests at once. Do not move answers back to `req.session`. Restarting the server clears them, and `npm run dev` restarts when you edit a route or data file.
- **The RPA service is slow**: about 8 seconds for the default holding, 30 for a large one. A copy is kept for a day in the computer's temporary folder. If you change the shape of the holding data, change the file name in `v18-sd-1-holding.js` so old copies are not read.
- **Do not use the draw plugin's own `split()`** (0.0.52-alpha). On touch screens "Add point" stays disabled until the line already crosses the parcel, and some corner-to-corner lines freeze it. We draw with `newLine()` and cut with `split-polygon.js`.
- **The server checks everything again.** The browser sends shapes for a split or a boundary, and the server works out the areas itself. Keep it that way.
- **The map removes everything before ": " in the page title.** `_map-page.html` uses a non-breaking space after "Error:" so it stays. Do not put a colon and a normal space in a title.
- **On a phone the map is a new one each time it opens.** Anything done once must be done again on `map:ready`.
- **Help is hidden on a phone while drawing.** Opening it closes the map, which would lose the line.
- **If pages stop loading**, stop the server and empty `.tmp/sessions`. The kit's session files build up.

## Test data

- Default holding: SBI 106332870 (33 parcels, 26 with one land cover). `?sbi=` followed by 9 digits swaps it. `?r=1` starts again.
- Good parcel for most journeys: **SK8690 2976** (Arable Land, 13.4541 ha). It touches SK8690 2249 and SK8690 4550.
- Parcel with nothing touching it: **SK8287 1468**. It also has several land covers.
- Receiving business: SBI **987654321** (Hill Top Farm, made up). Any other SBI is not recognised.
- After sending a transfer, use the "Prototype only" link to answer as the receiving business.

## How to check a change

There are no automated tests for `sd-1`. After any change, run `npm run dev` and:

1. Go through each journey you touched, from `select-land` to `track`.
2. Submit each page empty, and check the error summary links to the right field.
3. Go back from `check`, and make sure the answers are still there.
4. Repeat at 1440 and 390 wide. On a phone, open the map, draw, and close it.
5. If you changed a shared file, open `/v18/ur-1/view-land` as well.

Not yet checked: the Outdoor and Light base maps in `sd-1` (they need `OS_API_KEY`), and drawing on parcels with holes or in several pieces.

## Assumptions, not decisions

These were picked so the design could be tried. The team has not answered them. Do not treat them as policy, and keep them easy to change. The full list of 35 is in Karl's doc "Questions about changing land online". It is private, so ask him for the answers.

| Subject | What the prototype does |
|---|---|
| Land cover | Whole parcel only, and only if it has one land cover now. This is a limit of the existing service |
| Merging | Parcels with different land covers can be merged. Each cover keeps its area |
| Splitting | Exactly 2 parcels in each request |
| Moving a boundary into another of the farmer's parcels | That parcel gets smaller, and both areas are shown |
| Land left outside a moved boundary | Says how much would no longer be in any of their parcels |
| Transfers | The receiving business accepts or declines all of the land. Then the RPA checks it and decides |
| Leases | Pages avoid saying whether leased land leaves the holding |
| Dates | Today or in the past |

Karl has confirmed two things: the receiving business must accept a transfer, and registering new land is out of scope until the legal protections are worked out.

## What might come next

Do not start these without being asked.

- A start page for demos, listing the 5 changes with the test parcel and SBI beside them.
- Changes from the team's answers to the questions.
- New screenshots, once the layout has settled.
- Remove `not-built.html` and its route. Nothing leads there now that all 5 changes are built.
- The mock-ups canvas still shows the panel on the right. The prototype is the up-to-date version.

## Paragraph for CLAUDE.md

`CLAUDE.md` does not mention `sd-1` yet. With Karl's agreement, add `v18/sd-1` to the list of active versions, and this after the `v18/ur-1` paragraph:

> `v18/sd-1` is a speculative design for telling the RPA about changes to land: change a land cover, merge, split, move a boundary, and transfer or remove. Start at `/v18/sd-1/select-land`. Answers are kept in server memory under the cookie `v18-sd-1`, not in the kit's session, which can lose them when map pages make several requests at once. Parcels come from the RPA WFS on the server (`app/data/v18-sd-1-holding.js`, kept for a day in the temporary folder), and pages show the real SBI. Every map page extends `_map-page.html` and draws with `land-change-map.js`. Help with using the map is in `help-land-changes.html`; hints about questions stay on the pages. Read `app/views/v18/_design-history/brief-sd-1.md` before changing it.
