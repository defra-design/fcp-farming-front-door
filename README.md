# fcp-farming-front-door

test change - on branch 2

test - for heroku failure


## OS maps key

The v18 1.3, 1.3.1, 1.3.2 and ur-1 map pages use OS Maps API (raster) tiles for the Outdoor and Light base maps. To see them locally:

1. Copy `.env.example` to `.env` (it is git-ignored).
2. Set `OS_API_KEY=` to the OS Data Hub key.
3. Restart `npm run dev`.

Never commit the key or put it in a page. The server adds it when it fetches tiles from OS, so the browser never sees it. If the prototype is hosted, set `OS_API_KEY` as an environment variable there.
