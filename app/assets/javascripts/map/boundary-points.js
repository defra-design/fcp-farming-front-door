// Fewer points to move when changing a parcel's boundary, for v18/sd-1.
//
//   AppMap.boundaryPoints(rings, original)   rings are a polygon's coordinates, and original is the
//   parcel's before any changes. Returns:
//     rings       the same shape with only the points that give it its shape
//     restore     fn(edited) puts the points left out back wherever the boundary wasn't moved,
//                 or was moved and has been put back
//
// The RPA's boundaries have a point every few metres, so without this, moving one side of a field
// would mean moving dozens of them.
window.AppMap = window.AppMap || {}

;(function () {
  const LEAVE_OUT_WITHIN = 2      // metres a point can be from the simpler line and still be left out
  const METRES_PER_DEGREE = 111320

  // Metres from p to the line between a and b
  function away (p, a, b, across) {
    const flat = ([lng, lat]) => [(lng - a[0]) * METRES_PER_DEGREE * across, (lat - a[1]) * METRES_PER_DEGREE]
    const [[px, py], [bx, by]] = [flat(p), flat(b)]
    const length = bx * bx + by * by
    const t = length ? Math.max(0, Math.min(1, (px * bx + py * by) / length)) : 0
    return Math.hypot(px - bx * t, py - by * t)
  }

  // The indexes to keep between 2 kept points: the furthest from the line between them, if it is
  // too far to leave out, and so on either side of it (the Douglas-Peucker method)
  function keepBetween (ring, first, last, across) {
    let furthest = { distance: LEAVE_OUT_WITHIN, index: null }
    for (let i = first + 1; i < last; i++) {
      const distance = away(ring[i], ring[first], ring[last], across)
      if (distance > furthest.distance) furthest = { distance, index: i }
    }
    if (furthest.index === null) return []
    return [...keepBetween(ring, first, furthest.index, across), furthest.index, ...keepBetween(ring, furthest.index, last, across)]
  }

  function simplify (closed) {
    const across = Math.cos(closed[0][1] * Math.PI / 180)
    const furthestFrom = (ring, from) => ring.reduce((best, p, i) => {
      const distance = away(p, from, from, across)
      return distance > best.distance ? { distance, index: i } : best
    }, { distance: -1, index: 0 }).index

    // Start from a corner, as the first point is always kept and could be halfway along a side
    const open = closed.slice(0, -1)
    const corner = furthestFrom(open, open[0])
    const ring = [...open.slice(corner), ...open.slice(0, corner), open[corner]]
    const opposite = furthestFrom(ring, ring[0])
    const kept = [0, ...keepBetween(ring, 0, opposite, across), opposite, ...keepBetween(ring, opposite, ring.length - 1, across), ring.length - 1]
    // A small or thin parcel can lose too many to still be a shape
    return kept.length < 4 ? { ring, kept: ring.map((_, i) => i) } : { ring, kept }
  }

  window.AppMap.boundaryPoints = function (rings, original) {
    const key = (a, b) => [...a, ...b].map(n => n.toFixed(7)).join()
    const leftOut = new Map()     // the points left out between 2 points, by those 2 points
    const simplifyAll = (all) => all.map(closed => {
      const { ring, kept } = simplify(closed)
      kept.slice(1).forEach((index, i) => {
        const between = ring.slice(kept[i] + 1, index)
        leftOut.set(key(ring[kept[i]], ring[index]), between)
        leftOut.set(key(ring[index], ring[kept[i]]), between.slice().reverse())
      })
      return kept.map(i => ring[i])
    })
    simplifyAll(original)
    const simpler = simplifyAll(rings)
    return {
      rings: simpler,
      restore: (edited) => edited.map(ring => ring.flatMap((p, i) => (
        i === ring.length - 1 ? [p] : [p, ...(leftOut.get(key(p, ring[i + 1])) || [])]
      )))
    }
  }
})()
