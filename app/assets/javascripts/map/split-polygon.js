// Cuts a parcel in 2 along a line, for v18/sd-1.
//
//   AppMap.splitPolygon(rings, line)  rings are a polygon's coordinates and line is a list of points.
//                                     Returns the coordinates of the 2 new polygons, or null if the
//                                     line doesn't cut the parcel into exactly 2
//
// Defra's draw plugin (0.0.52-alpha) has a split tool, but on a touch screen it keeps Add point
// disabled until the line already crosses the parcel, so nobody can draw one.
window.AppMap = window.AppMap || {}

;(function () {
  // Lengthens the line a little at both ends, so ends placed on the boundary still cross it
  function lengthen (line) {
    const beyond = ([x, y], [fromX, fromY]) => [x + (x - fromX) * 0.01, y + (y - fromY) * 0.01]
    return [beyond(line[0], line[1]), ...line.slice(1, -1), beyond(line[line.length - 1], line[line.length - 2])]
  }

  // Where 2 segments cross, as how far along each it is. Leaves out the far end of the second, so
  // crossing at a corner of the parcel counts once
  function crossing ([ax, ay], [bx, by], [cx, cy], [dx, dy]) {
    const across = (bx - ax) * (dy - cy) - (by - ay) * (dx - cx)
    if (across === 0) return null
    const t = ((cx - ax) * (dy - cy) - (cy - ay) * (dx - cx)) / across
    const u = ((cx - ax) * (by - ay) - (cy - ay) * (bx - ax)) / across
    return t >= 0 && t <= 1 && u >= 0 && u < 1 ? { t, u } : null
  }

  function crossingsOf (line, ring) {
    const found = []
    for (let i = 0; i < line.length - 1; i++) {
      for (let j = 0; j < ring.length - 1; j++) {
        const at = crossing(line[i], line[i + 1], ring[j], ring[j + 1])
        if (at) found.push({ i, j, ...at, point: [0, 1].map(k => line[i][k] + (line[i + 1][k] - line[i][k]) * at.t) })
      }
    }
    return found.sort((a, b) => a.i - b.i || a.t - b.t)
  }

  function contains (ring, [x, y]) {
    let inside = false
    for (let i = 0, j = ring.length - 2; i < ring.length - 1; j = i++) {
      const [[xi, yi], [xj, yj]] = [ring[i], ring[j]]
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside
    }
    return inside
  }

  // The corners of the parcel passed going round from one crossing to the other
  function cornersBetween (ring, from, to) {
    const corners = ring.slice(0, -1)
    if (from.j === to.j && to.u > from.u) return []
    const passed = []
    let k = from.j
    do {
      k = (k + 1) % corners.length
      passed.push(corners[k])
    } while (k !== to.j)
    return passed
  }

  window.AppMap.splitPolygon = function ([outside, ...holes], drawn) {
    if (drawn.length < 2) return null
    const line = lengthen(drawn)
    const crossings = crossingsOf(line, outside)
    if (crossings.length !== 2 || holes.some(hole => crossingsOf(line, hole).length)) return null

    const [start, end] = crossings
    const cut = [start.point, ...line.slice(start.i + 1, end.i + 1), end.point]
    const middle = [0, 1].map(k => (cut[0][k] + cut[1][k]) / 2)
    if (!contains(outside, middle)) return null

    const parts = [
      [start.point, ...cornersBetween(outside, start, end), ...cut.slice().reverse()],
      [end.point, ...cornersBetween(outside, end, start), ...cut]
    ].map(ring => [ring])
    holes.forEach(hole => (contains(parts[0][0], hole[0]) ? parts[0] : parts[1]).push(hole))
    return parts
  }
})()
