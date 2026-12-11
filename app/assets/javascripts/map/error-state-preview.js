// Error states preview, for /v18/ur-1/error-states. Lets a content designer see each error or
// empty state in context on the real view-land and view-land-parcel pages:
//
//   ?state=load-error    the land data fails to load (both pages)
//   ?state=no-parcels    the business has no land parcels (view-land)
//   ?state=no-hedgerows  the parcel has no hedgerows (view-land-parcel)
//   ?state=no-dates      no land cover has a date, so Last updated is blank (view-land-parcel)
//   ?state=no-os-tiles   the OS Outdoor and Light base maps fail to load (both pages)
//   ?filter=<text>       fills in Find a land parcel (view-land), e.g. ?filter=KP
//
// With none of these in the address, every method here passes things through unchanged.
window.urPreview = (function () {
  const params = new URLSearchParams(window.location.search)
  const STATES = ['load-error', 'no-parcels', 'no-hedgerows', 'no-dates', 'no-os-tiles']
  const state = STATES.includes(params.get('state')) ? params.get('state') : null
  const filter = params.get('filter') || ''

  const empty = () => ({ type: 'FeatureCollection', features: [] })
  const fail = () => { throw new Error('Error states preview: ?state=load-error') }

  // OS style URL; with no-os-tiles the server points its tiles at an address that returns 503
  function osStyle (url) {
    return state === 'no-os-tiles' ? url + '?tiles=off' : url
  }

  // The map opens on the base map saved in localStorage (map:mapStyleId), else the first in
  // mapStyles (Satellite). For no-os-tiles, open on Outdoor, then put the saved choice back
  // once the map is up so the next normal visit isn't affected.
  const STYLE_KEY = 'map:mapStyleId'
  let savedStyle
  function beforeMap () {
    if (state !== 'no-os-tiles') return
    try {
      savedStyle = localStorage.getItem(STYLE_KEY)
      localStorage.setItem(STYLE_KEY, 'outdoor')
    } catch (e) { /* storage unavailable */ }
  }
  function afterMap (interactiveMap) {
    if (state !== 'no-os-tiles') return
    interactiveMap.on('map:ready', () => setTimeout(() => {
      try {
        if (savedStyle == null) localStorage.removeItem(STYLE_KEY)
        else localStorage.setItem(STYLE_KEY, savedStyle)
      } catch (e) { /* storage unavailable */ }
    }, 0))
  }

  // view-land: [parcels, landCovers]
  function landData ([parcels, covers]) {
    if (state === 'load-error') fail()
    if (state === 'no-parcels') return [empty(), empty()]
    return [parcels, covers]
  }

  // view-land-parcel: [allParcels, landCovers, hedgerows]
  function parcelData ([parcels, covers, hedges]) {
    if (state === 'load-error') fail()
    if (state === 'no-hedgerows') hedges = empty()
    if (state === 'no-dates') {
      covers = {
        ...covers,
        features: (covers.features || []).map(f => ({ ...f, properties: { ...f.properties, VALID_FROM: null } }))
      }
    }
    return [parcels, covers, hedges]
  }

  return { state, filter, osStyle, beforeMap, afterMap, landData, parcelData }
})()
