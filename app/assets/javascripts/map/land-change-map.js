// The map on the v18/sd-1 land change pages. Loaded by v18/sd-1/_map-page.html.
//
//   AppMap.landChange.init({
//     selected     ngc (SHEET_ID + PARCEL_ID) of the selected parcel
//     picked       ngcs of other parcels to show as selected too (merging)
//     selectable   true to let people select a parcel on the map. The map opens on the whole
//                  holding; other pages open zoomed in on the selected parcel
//     pickable     'touching' to let people pick parcels to merge with, or 'any' to pick any. Opens
//                  on the picked parcels and those that touch them
//     splittable   true to add a button for drawing a line that splits the parcel (needs the draw
//                  plugin's script and split-polygon.js on the page)
//     movable      true to add a button for moving the parcel's boundary (needs the draw plugin's
//                  script and boundary-points.js on the page)
//     labelIds     true to label every parcel with its ID
//     label        name to show on the selected parcel (default: its ID)
//     after        the change being asked for, one of:
//       newCover   a land cover's name: tints the parcel and takes the place of label
//       outline    the outside edge of the merged parcel, as lines
//       parts      the 2 new parcels, as polygon coordinates
//       shape      the parcel with its boundary moved, as polygon coordinates. Goes with
//       oldBoundary  the parts that moved, where they were, as lines
//       others     the parcels that lose land to it: [{ ngc, outline }], outline being lines
//       leaving    true: the selected parcels are leaving the holding
//   })
//   AppMap.landChange.select(ngc)        show a parcel as selected (from the list)
//   AppMap.landChange.setPicked(ngcs)    show these as picked, with the boundaries that would go
//   AppMap.landChange.setNewCover(name)  change the new land cover, or '' for none
//   AppMap.landChange.showAfter(on)      show the parcels after the change, or as they are now
//   AppMap.landChange.onSelect(fn)       fn(ngc) when a parcel is selected or picked on the map
//   AppMap.landChange.onReady(fn)        fn(parcels) once the parcels have loaded
//   AppMap.landChange.onSplit(fn)        fn({ parts, shares }) when a line splits the parcel.
//                                        shares is how much of the area each has, adding up to 1
//   AppMap.landChange.onMove(fn)         fn(shape) with the polygon coordinates when the boundary is
//                                        moved. The page then calls setMoved
//   AppMap.landChange.setMoved(after)    show { shape, oldBoundary, others }, or null to put it back
window.AppMap = window.AppMap || {}

;(function () {
  const PLUGIN = '/plugin-assets/%40defra%2Finteractive-map-v52'
  const NONE = '__none__'         // matches no parcel
  const LABEL_PREFIX = 'land-change-label:'
  const SELECTED = '#ffdd00'
  const CHANGED = '#d4351c'
  const SPLIT_ID = 'split-parcel'
  const MOVE_ID = 'move-boundary'

  let options = {}
  let map = null                  // the MapLibre map, from map:ready
  let parcels = null
  let selected = null
  let picked = []
  let after = {}
  let showing = true              // whether to show after, or the parcels as they are now
  let notify = () => {}
  let notifyReady = () => {}
  let notifySplit = () => {}
  let notifyMove = () => {}
  let framed = false
  let wired = false
  let interact = null
  let drawPlugin = null

  const coverColour = (name) => {
    const cover = (window.AppMap.LSM_LAND_COVERS || []).find(c => c.name === name)
    return cover ? cover.colour : '#cccccc'
  }

  // [west, south, east, north]
  function boundsOf (features) {
    const b = [Infinity, Infinity, -Infinity, -Infinity]
    features.forEach(f => {
      const points = f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates.flat(2) : f.geometry.coordinates.flat(1)
      points.forEach(([lng, lat]) => {
        b[0] = Math.min(b[0], lng); b[1] = Math.min(b[1], lat)
        b[2] = Math.max(b[2], lng); b[3] = Math.max(b[3], lat)
      })
    })
    return b
  }

  const chosen = () => [selected, ...picked].filter(Boolean)
  const chosenParcels = () => parcels.features.filter(f => chosen().includes(f.properties.ngc))
  const newCover = () => (showing && after.newCover) || ''
  // Merging, splitting and moving a boundary change the shapes, so they are drawn in place of the selected parcels
  const newShapes = () => showing && !!(after.outline || after.parts || after.shape)
  const lines = (coordinates) => ({ type: 'Feature', properties: {}, geometry: { type: 'MultiLineString', coordinates } })
  const polygon = (coordinates) => ({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates } })

  // Relative area, for comparing shapes that are close together
  function sizeOf (feature) {
    const { type, coordinates } = feature.geometry
    return (type === 'MultiPolygon' ? coordinates : [coordinates]).flat().reduce((total, ring) => {
      let sum = 0
      for (let i = 0; i < ring.length - 1; i++) {
        sum += (ring[i][0] - ring[0][0]) * (ring[i + 1][1] - ring[0][1]) - (ring[i + 1][0] - ring[0][0]) * (ring[i][1] - ring[0][1])
      }
      return total + Math.abs(sum / 2)
    }, 0)
  }

  // Centre of a parcel's (largest) outer ring, for its label
  function centreOf (feature) {
    const rings = feature.geometry.type === 'MultiPolygon'
      ? feature.geometry.coordinates.map(p => p[0])
      : [feature.geometry.coordinates[0]]
    let best = { area: 0, at: rings[0][0] }
    rings.forEach(ring => {
      const [ox, oy] = ring[0]
      let area = 0; let x = 0; let y = 0
      for (let i = 0; i < ring.length - 1; i++) {
        const [ax, ay, bx, by] = [ring[i][0] - ox, ring[i][1] - oy, ring[i + 1][0] - ox, ring[i + 1][1] - oy]
        const cross = ax * by - bx * ay
        area += cross; x += (ax + bx) * cross; y += (ay + by) * cross
      }
      if (Math.abs(area) > best.area) best = { area: Math.abs(area), at: [ox + x / (3 * area), oy + y / (3 * area)] }
    })
    return best.at
  }

  // The main block of the holding, so one parcel miles away doesn't shrink all the others to
  // specks. Parcels left out can still be selected from the list, which moves the map to them.
  function mainBlock (features) {
    const middle = (values) => values.slice().sort((a, b) => a - b)[Math.floor(values.length / 2)]
    const centres = features.map(centreOf)
    const [lng, lat] = [middle(centres.map(c => c[0])), middle(centres.map(c => c[1]))]
    const away = centres.map(c => Math.hypot((c[0] - lng) * Math.cos(lat * Math.PI / 180), c[1] - lat))
    const limit = middle(away) * 4
    const near = features.filter((f, i) => away[i] <= limit)
    return near.length >= features.length * 0.8 ? near : features
  }

  // Labels are images because the base maps have no glyphs, so MapLibre can't draw text on them
  function labelImage (text) {
    const ratio = Math.max(1, Math.round(window.devicePixelRatio || 1))
    const font = 'bold 15px "GDS Transport", arial, sans-serif'
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')
    ctx.font = font
    canvas.width = Math.ceil(ctx.measureText(text).width + 10) * ratio
    canvas.height = 24 * ratio
    ctx.scale(ratio, ratio)
    ctx.font = font
    ctx.textBaseline = 'middle'
    ctx.lineJoin = 'round'
    ctx.lineWidth = 4
    ctx.strokeStyle = '#0b0c0c'
    ctx.fillStyle = '#ffffff'
    ctx.strokeText(text, 5, 12)
    ctx.fillText(text, 5, 12)
    return [ctx.getImageData(0, 0, canvas.width, canvas.height), { pixelRatio: ratio }]
  }

  function labelPoints () {
    const at = (feature, text) => ({
      type: 'Feature',
      properties: { label: LABEL_PREFIX + text },
      geometry: { type: 'Point', coordinates: centreOf(feature) }
    })
    const labels = []
    if (newShapes() && after.parts) {
      after.parts.forEach((part, i) => labels.push(at(polygon(part), 'New parcel ' + (i + 1))))
    } else if (newShapes() && after.shape) {
      const parcel = chosenParcels()[0]
      if (parcel) labels.push(at(polygon(after.shape), parcel.properties.id))
    } else if (newShapes()) {
      const biggest = chosenParcels().sort((a, b) => sizeOf(b) - sizeOf(a))[0]
      if (biggest) labels.push(at(biggest, 'New parcel'))
    }
    parcels.features.forEach(f => {
      const isChosen = chosen().includes(f.properties.ngc)
      if (isChosen && newShapes()) return
      if (options.selectable || options.labelIds) labels.push(at(f, f.properties.id))
      else if (isChosen) labels.push(at(f, newCover() || options.label || f.properties.id))
    })
    return { type: 'FeatureCollection', features: labels }
  }

  // The boundaries that would go: those between parcels being merged, or where a moved one was
  function removedBorders () {
    if (showing && after.oldBoundary) return lines(after.oldBoundary)
    if (options.pickable !== 'touching') return lines([])
    return lines(parcels.borders.filter(({ a, b }) => chosen().includes(a) && chosen().includes(b)).flatMap(b => b.lines))
  }

  const othersChanged = () => (newShapes() && after.others) || []

  function newOutline () {
    if (!newShapes()) return lines([])
    return lines(after.outline || after.shape || after.parts.flat())
  }

  function addLayers () {
    if (map.getSource('parcels')) return
    map.addSource('parcels', { type: 'geojson', data: parcels, promoteId: 'ngc' })
    map.addSource('parcel-labels', { type: 'geojson', data: labelPoints() })

    const line = (id, colour, width, filter) => map.addLayer({
      id, type: 'line', source: 'parcels', layout: { 'line-join': 'round' }, paint: { 'line-color': colour, 'line-width': width }, ...(filter ? { filter } : {})
    })
    const isSelected = ['==', ['get', 'ngc'], NONE]
    map.addLayer({ id: 'parcels-fill', type: 'fill', source: 'parcels', paint: { 'fill-color': '#1d70b8', 'fill-opacity': ['case', ['boolean', ['feature-state', 'hover'], false], 0.25, 0] } })
    line('parcels-casing', '#ffffff', 4)
    line('parcels-outline', '#1d70b8', 2)
    map.addLayer({ id: 'parcel-changed', type: 'fill', source: 'parcels', filter: isSelected, paint: { 'fill-opacity': 0.5 } })
    line('parcel-selected-casing', '#0b0c0c', 7, isSelected)
    line('parcel-selected', SELECTED, 3, isSelected)
    map.addSource('others-outline', { type: 'geojson', data: lines([]) })
    map.addSource('removed-borders', { type: 'geojson', data: removedBorders() })
    map.addSource('new-outline', { type: 'geojson', data: newOutline() })
    const overlay = (id, source, colour, width, dash) => map.addLayer({
      id, type: 'line', source, layout: { 'line-join': 'round', 'line-cap': dash ? 'butt' : 'round' }, paint: { 'line-color': colour, 'line-width': width, ...(dash ? { 'line-dasharray': dash } : {}) }
    })
    overlay('others-outline-casing', 'others-outline', '#ffffff', 4)
    overlay('others-outline', 'others-outline', '#1d70b8', 2)
    overlay('removed-borders-casing', 'removed-borders', '#ffffff', 7)
    overlay('removed-borders', 'removed-borders', CHANGED, 3, [2.5, 1.5])
    overlay('new-outline-casing', 'new-outline', '#ffffff', 7)
    overlay('new-outline', 'new-outline', CHANGED, 3)
    map.addLayer({
      id: 'parcel-labels',
      type: 'symbol',
      source: 'parcel-labels',
      layout: { 'icon-image': ['get', 'label'], 'icon-padding': 4 }
    })
    draw()
  }

  // Puts the current selection and change on the map
  function draw () {
    if (!map || !parcels || !map.getLayer('parcel-selected')) return
    const cover = newCover()
    const isChosen = ['in', ['get', 'ngc'], ['literal', newShapes() ? [NONE] : chosen()]]
    ;['parcel-changed', 'parcel-selected-casing', 'parcel-selected'].forEach(id => map.setFilter(id, isChosen))
    // Their old outlines would show inside the new shape
    const isUnchanged = ['!', ['in', ['get', 'ngc'], ['literal', newShapes() ? [...chosen(), ...othersChanged().map(o => o.ngc)] : [NONE]]]]
    ;['parcels-casing', 'parcels-outline'].forEach(id => map.setFilter(id, isUnchanged))
    const leaving = showing && !!after.leaving
    const changed = !!cover || leaving
    map.setPaintProperty('parcel-changed', 'fill-color', leaving ? CHANGED : coverColour(cover))
    map.setPaintProperty('parcel-changed', 'fill-opacity', leaving ? 0.35 : cover ? 0.5 : 0)
    map.setPaintProperty('parcel-selected', 'line-color', changed ? CHANGED : SELECTED)
    map.setPaintProperty('parcel-selected-casing', 'line-color', changed ? '#ffffff' : '#0b0c0c')
    map.getSource('others-outline').setData(lines(othersChanged().flatMap(o => o.outline)))
    map.getSource('removed-borders').setData(removedBorders())
    map.getSource('new-outline').setData(newOutline())
    map.getSource('parcel-labels').setData(labelPoints())
  }

  function wire () {
    if (wired) return
    wired = true
    map.on('styleimagemissing', (e) => {
      if (!e.id.startsWith(LABEL_PREFIX) || map.hasImage(e.id)) return
      map.addImage(e.id, ...labelImage(e.id.slice(LABEL_PREFIX.length)))
    })
    if (!(options.selectable || options.pickable) || interact) return

    let hovered = null
    const hover = (ngc) => {
      if (ngc === hovered) return
      if (hovered) map.setFeatureState({ source: 'parcels', id: hovered }, { hover: false })
      hovered = ngc
      if (hovered) map.setFeatureState({ source: 'parcels', id: hovered }, { hover: true })
      map.getCanvas().style.cursor = hovered ? 'pointer' : ''
    }
    map.on('mousemove', 'parcels-fill', (e) => hover(e.features[0].id))
    map.on('mouseleave', 'parcels-fill', () => hover(null))
    map.on('click', 'parcels-fill', (e) => pick(e.features[0].id))
  }

  function pick (ngc) {
    if (!ngc) return
    // Which parcels are picked is up to the page, as only some can be merged
    if (options.selectable) {
      selected = ngc
      draw()
    }
    notify(ngc)
  }

  // Space to leave around what the map is framed on, in pixels. Less on a phone, where there is
  // little to spare
  function framePadding () {
    if (AppMap.fullscreen.isMobile()) return 30
    return options.selectable || options.pickable ? 40 : 90
  }

  // Moves the map only if the selected (and picked) parcels aren't all in view
  function showSelected () {
    const shown = parcels ? chosenParcels() : []
    if (!map || !shown.length) return
    const [west, south, east, north] = boundsOf(shown)
    const view = map.getBounds()
    if (view.contains([west, south]) && view.contains([east, north])) return
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    map.fitBounds([[west, south], [east, north]], { padding: options.selectable ? 90 : framePadding(), maxZoom: 15, ...(still ? { duration: 0 } : {}) })
  }

  function enableInteract () {
    if (interact && map && map.getLayer('parcels-fill')) {
      interact.enable({ layers: [{ layerId: 'parcels-fill', idProperty: 'ngc', selectedStroke: 'transparent' }] })
    }
  }

  // The parcels the map opens on
  function parcelsToFrame () {
    if (options.selectable) return mainBlock(parcels.features)
    if (!options.pickable) return chosenParcels()
    const near = new Set(chosen())
    parcels.borders.forEach(({ a, b }) => {
      if (chosen().includes(a)) near.add(b)
      if (chosen().includes(b)) near.add(a)
    })
    return parcels.features.filter(f => near.has(f.properties.ngc))
  }

  // ── Splitting ────────────────────────────────────────────────────────────────
  // Defra's draw plugin draws the line and split-polygon.js cuts the parcel along it. A copy of the
  // parcel is given to the plugin while drawing, so the line can snap to its edge.
  const parcelShape = () => parcels.features.find(f => f.properties.ngc === selected).geometry

  // Stops Done until the line goes right across. Only once a point has been placed: saying no any
  // earlier would stop people placing points on a touch screen
  function checkLine ({ feature, phase }) {
    if (phase === 'preview' || phase === 'place') return true
    const line = feature.geometry.coordinates
    if (line.length < 2) return true
    return { valid: !!AppMap.splitPolygon(parcelShape().coordinates, line), reason: 'The line must go from one edge of the parcel to another' }
  }

  function startSplit () {
    if (!parcels) return
    showing = false
    draw()
    drawPlugin.addFeature({ id: SPLIT_ID, geometry: parcelShape(), stroke: SELECTED, fill: 'rgba(0, 0, 0, 0)', strokeWidth: 3 })
    drawPlugin.newLine(SPLIT_ID + '-line', { stroke: CHANGED, snapLayers: ['stroke-inactive.cold'], onGeometryChange: checkLine })
  }

  function endSplit () {
    drawPlugin.deleteFeature([SPLIT_ID, SPLIT_ID + '-line'])
    showing = true
    draw()
  }

  function wireSplit (interactiveMap) {
    interactiveMap.on('draw:ready', () => {
      const slot = { slot: 'top-middle', showLabel: true }
      interactiveMap.addButton('splitParcel', { label: 'Draw a line', onClick: startSplit, mobile: slot, tablet: slot, desktop: slot })
    })
    interactiveMap.on('draw:cancelled', endSplit)
    interactiveMap.on('draw:created', (feature) => {
      const cut = AppMap.splitPolygon(parcelShape().coordinates, feature.geometry.coordinates)
      if (cut) {
        // Number them from west to east, so redrawing a similar line keeps the numbers the same way
        const shapes = cut.map(polygon).sort((a, b) => centreOf(a)[0] - centreOf(b)[0])
        after = { parts: shapes.map(f => rounded(f.geometry.coordinates)) }
        const sizes = after.parts.map(part => sizeOf(polygon(part)))
        notifySplit({ parts: after.parts, shares: sizes.map(size => size / (sizes[0] + sizes[1])) })
      }
      endSplit()
    })
  }

  // 8 decimal places is about a millimetre
  const rounded = (rings) => rings.map(ring => ring.map(p => p.map(n => Number(n.toFixed(8)))))

  // ── Moving the boundary ──────────────────────────────────────────────────────
  // Defra's draw plugin moves, adds and deletes points on a copy of the parcel. The parcel as it is
  // now stays on the map underneath, so people can see how far they have moved from it.
  let points = null               // from boundary-points.js, for the boundary being moved

  function startMove () {
    if (!parcels) return
    points = AppMap.boundaryPoints(after.shape || parcelShape().coordinates, parcelShape().coordinates)
    showing = false
    draw()
    drawPlugin.addFeature({ id: MOVE_ID, geometry: { type: 'Polygon', coordinates: points.rings }, stroke: CHANGED, fill: 'rgba(0, 0, 0, 0)', strokeWidth: 3 })
    drawPlugin.editFeature(MOVE_ID, { snapLayers: ['parcels-outline'] })
  }

  function endMove () {
    drawPlugin.deleteFeature([MOVE_ID])
    showing = true
    draw()
  }

  function wireMove (interactiveMap) {
    interactiveMap.on('draw:ready', () => {
      const slot = { slot: 'top-middle', showLabel: true }
      interactiveMap.addButton('moveBoundary', { label: 'Move the boundary', onClick: startMove, mobile: slot, tablet: slot, desktop: slot })
    })
    interactiveMap.on('draw:cancelled', endMove)
    interactiveMap.on('draw:edited', (feature) => {
      endMove()
      notifyMove(rounded(points.restore(feature.geometry.coordinates)))
    })
  }

  // Runs once the map is ready and the parcels have arrived, whichever is last
  function start () {
    if (!map || !parcels) return
    const go = () => {
      if (!framed) {
        framed = true
        const focus = parcelsToFrame()
        if (focus.length) {
          const [west, south, east, north] = boundsOf(focus)
          map.fitBounds([[west, south], [east, north]], { padding: framePadding(), duration: 0 })
        }
        map.once('idle', AppMap.fullscreen.hideLoading)
      }
      wire()
      addLayers()
      enableInteract()
      if (options.selectable) showSelected()
    }
    if (map.isStyleLoaded()) go(); else map.once('idle', go)
  }

  function init (opts) {
    options = opts
    selected = options.selected
    picked = options.picked || []
    after = options.after || {}

    // On a phone the map opens full screen, where Defra's interact plugin gives a crosshair and a
    // Select button. On larger screens a click on the map is more reliable (as in v18/1.3).
    if ((options.selectable || options.pickable) && AppMap.fullscreen.isMobile()) {
      interact = defra.interactPlugin({ interactionModes: ['selectFeature'], multiSelect: false })
    }

    if (options.splittable || options.movable) {
      drawPlugin = defra.drawPlugin({ strokeWidth: 3, editStroke: CHANGED })
    }

    const interactiveMap = new defra.InteractiveMap('map', {
      mapProvider: defra.maplibreProvider(),
      behaviour: 'hybrid',
      mapLabel: options.selectable || options.pickable ? 'Your land parcels' : 'Selected land parcel',
      minZoom: 6,
      maxZoom: 18,
      enableZoomControls: true,
      hasExitButton: true,
      // Defra hides other buttons while drawing, which is when people most need the help. Not on a
      // phone, where the help has to close the map and that would lose what they have drawn
      ...(AppMap.fullscreen.isMobile() ? {} : { applicationModes: { draw: { include: ['help'] } } }),
      mapStyle: { url: '/satellite-style.json', attribution: '© Esri, Maxar, Earthstar Geographics', backgroundColor: '#1a1a1a' },
      plugins: [
        defra.scaleBarPlugin({ units: 'metric' }),
        defra.mapStylesPlugin({
          mapStyles: [
            { id: 'satellite', label: 'Satellite', url: '/satellite-style.json', thumbnail: PLUGIN + '/assets/images/aerial-map-thumb.jpg', attribution: '© Esri, Maxar, Earthstar Geographics', backgroundColor: '#1a1a1a', mapColorScheme: 'dark', appColorScheme: 'dark' },
            { id: 'outdoor', label: 'Outdoor', url: '/os-outdoor-style.json', ...window.osMapBranding, thumbnail: PLUGIN + '/assets/images/outdoor-map-thumb.jpg', appColorScheme: 'light', mapColorScheme: 'light', backgroundColor: '#f5f5f0' },
            { id: 'positron', label: 'Light', url: '/os-light-style.json', ...window.osMapBranding, thumbnail: PLUGIN + '/assets/images/black-and-white-map-thumb.jpg', appColorScheme: 'light', mapColorScheme: 'light', backgroundColor: '#ffffff' }
          ]
        }),
        ...(interact ? [interact] : []),
        ...(drawPlugin ? [drawPlugin] : [])
      ]
    })

    interactiveMap.on('map:ready', (e) => {
      map = e.map
      framed = false     // on a phone the map is a new one each time it opens
      if (AppMap.helpPanel) AppMap.helpPanel.addMapButton(interactiveMap)
      start()
    })
    // Changing the base map removes the page's layers
    interactiveMap.on('map:stylechange', () => {
      if (!map) return
      map.once('idle', start)
    })
    if (interact) {
      // The action bar mounts a little after the map opens, so keep trying for about a second
      interactiveMap.on('app:opened', () => {
        let tries = 0
        const timer = setInterval(() => {
          enableInteract()
          if (++tries >= 12) clearInterval(timer)
        }, 100)
      })
      const fromInteract = ({ selectedFeatures }) => {
        const f = selectedFeatures && selectedFeatures[0]
        if (!f) return
        pick(f.featureId != null ? f.featureId : f.properties.ngc)
        // Let the same parcel be picked again, to take it out
        if (options.pickable) interact.clear()
      }
      interactiveMap.on('interact:selectionchange', fromInteract)
      if (options.selectable) interactiveMap.on('interact:done', fromInteract)
    }
    if (options.splittable) wireSplit(interactiveMap)
    if (options.movable) wireMove(interactiveMap)
    AppMap.fullscreen.init({ interactiveMap })

    fetch('/v18/sd-1/parcels.json')
      .then(r => { if (!r.ok) throw new Error(r.status); return r.json() })
      .then(data => { parcels = data; notifyReady(parcels); start() })
      .catch(err => {
        console.error('Could not load the land parcels for the map:', err)
        AppMap.fullscreen.hideLoading()
      })
  }

  window.AppMap.landChange = {
    init,
    select (ngc) { selected = ngc; draw(); showSelected() },
    setPicked (ngcs) { picked = ngcs; draw(); if (framed) showSelected() },
    setNewCover (name) { after = { newCover: name }; draw() },
    showAfter (on) { showing = on; draw() },
    onSelect (fn) { notify = fn },
    onReady (fn) { notifyReady = fn; if (parcels) fn(parcels) },
    onSplit (fn) { notifySplit = fn },
    onMove (fn) { notifyMove = fn },
    setMoved (moved) { after = moved || {}; draw() }
  }
})()
