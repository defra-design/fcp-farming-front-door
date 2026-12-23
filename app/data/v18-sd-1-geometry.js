// Working out which parcels touch, and what merging, splitting or reshaping them gives, for
// v18/sd-1.
//
// Works in metres on a flat copy of the coordinates, which is accurate enough across one holding.

const { intersect } = require('@turf/intersect')

const TOLERANCE = 0.1     // metres apart that two boundaries can be and still count as the same
const MIN_BORDER = 1      // metres of shared boundary needed for two parcels to touch

const MIN_CHANGE = 0.001    // hectares (10 square metres). Less is the thickness of a drawn line

const METRES_PER_DEGREE = 111320

function flatten ([lng, lat], at) {
    return [lng * METRES_PER_DEGREE * Math.cos(at * Math.PI / 180), lat * METRES_PER_DEGREE]
}

function ringsOf (geometry) {
    return geometry.type === 'MultiPolygon' ? geometry.coordinates.flat() : geometry.coordinates
}

// Every edge of a parcel: its ends as [lng, lat] and in metres
function edgesOf (geometry, at) {
    const edges = []
    ringsOf(geometry).forEach(ring => {
        for (let i = 0; i < ring.length - 1; i++) {
            const [a, b] = [flatten(ring[i], at), flatten(ring[i + 1], at)]
            const length = Math.hypot(b[0] - a[0], b[1] - a[1])
            if (length > 0) edges.push({ from: ring[i], to: ring[i + 1], a, b, length })
        }
    })
    return edges
}

// How far along edge e (0 to 1) point p is, and how far p is from the endless line through e
function along (e, p) {
    const [dx, dy] = [(e.b[0] - e.a[0]) / e.length, (e.b[1] - e.a[1]) / e.length]
    const [px, py] = [p[0] - e.a[0], p[1] - e.a[1]]
    return { t: (px * dx + py * dy) / e.length, away: Math.abs(px * dy - py * dx) }
}

// The part of edge e, as [start, end] from 0 to 1, that other runs along. null if it doesn't
function overlap (e, other) {
    if (Math.min(e.a[0], e.b[0]) > Math.max(other.a[0], other.b[0]) + TOLERANCE ||
        Math.max(e.a[0], e.b[0]) < Math.min(other.a[0], other.b[0]) - TOLERANCE ||
        Math.min(e.a[1], e.b[1]) > Math.max(other.a[1], other.b[1]) + TOLERANCE ||
        Math.max(e.a[1], e.b[1]) < Math.min(other.a[1], other.b[1]) - TOLERANCE) return null
    const ends = [along(e, other.a).t, along(e, other.b).t].sort((x, y) => x - y)
    const [start, end] = [Math.max(0, ends[0]), Math.min(1, ends[1])]
    if ((end - start) * e.length < TOLERANCE * 2) return null
    const at = (t) => [e.a[0] + (e.b[0] - e.a[0]) * t, e.a[1] + (e.b[1] - e.a[1]) * t]
    return along(other, at(start)).away <= TOLERANCE && along(other, at(end)).away <= TOLERANCE ? [start, end] : null
}

function joined (spans) {
    return spans.sort((x, y) => x[0] - y[0]).reduce((list, [start, end]) => {
        const last = list[list.length - 1]
        if (last && start <= last[1] + 1e-9) last[1] = Math.max(last[1], end)
        else list.push([start, end])
        return list
    }, [])
}

// Part of an edge as a line, [[lng, lat], [lng, lat]]
function piece (edge, [start, end]) {
    const at = (t) => [0, 1].map(i => edge.from[i] + (edge.to[i] - edge.from[i]) * t)
    return [at(start), at(end)]
}

// Pairs of parcels that touch: [{ a, b, lines }], where lines is the boundary they share
function bordersOf (parcels) {
    if (!parcels.length) return []
    const middle = ringsOf(parcels[0].geometry)[0][0][1]
    const shapes = parcels.map(p => {
        const edges = edgesOf(p.geometry, middle)
        const [xs, ys] = [0, 1].map(i => edges.map(e => e.a[i]))
        return { ngc: p.ngc, edges, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] }
    })
    const borders = []
    shapes.forEach((a, i) => shapes.slice(i + 1).forEach(b => {
        if (a.box[0] > b.box[2] + TOLERANCE || a.box[2] < b.box[0] - TOLERANCE ||
            a.box[1] > b.box[3] + TOLERANCE || a.box[3] < b.box[1] - TOLERANCE) return
        const lines = []
        let length = 0
        a.edges.forEach(edge => {
            joined(b.edges.map(other => overlap(edge, other)).filter(Boolean)).forEach(span => {
                lines.push(piece(edge, span))
                length += (span[1] - span[0]) * edge.length
            })
        })
        if (length >= MIN_BORDER) borders.push({ a: a.ngc, b: b.ngc, lines })
    }))
    return borders
}

// The outside edge of several parcels, as lines: every edge except those they share
function outlineOf (parcels) {
    const middle = ringsOf(parcels[0].geometry)[0][0][1]
    const shapes = parcels.map(p => edgesOf(p.geometry, middle))
    const lines = []
    shapes.forEach((edges, i) => {
        const others = shapes.filter((_, j) => j !== i).flat()
        edges.forEach(edge => {
            let from = 0
            joined(others.map(other => overlap(edge, other)).filter(Boolean)).forEach(([start, end]) => {
                if ((start - from) * edge.length > TOLERANCE) lines.push(piece(edge, [from, start]))
                from = end
            })
            if ((1 - from) * edge.length > TOLERANCE) lines.push(piece(edge, [from, 1]))
        })
    })
    return lines
}

// The parcels that can be reached from the first by going from one parcel to one it touches
function connected (first, ngcs, borders) {
    const reached = new Set([first])
    let grew = true
    while (grew) {
        grew = false
        borders.forEach(({ a, b }) => {
            [[a, b], [b, a]].forEach(([here, there]) => {
                if (reached.has(here) && !reached.has(there) && ngcs.includes(there)) {
                    reached.add(there)
                    grew = true
                }
            })
        })
    }
    return reached
}

// at is a latitude to work from. Use the same one for shapes that will be compared
function areaOf (geometry, at) {
    // The first ring of a polygon is its outside and any others are holes
    return geometry.coordinates.reduce((total, ring, i) => {
        const points = ring.map(p => flatten(p, at))
        const [ox, oy] = points[0]
        let sum = 0
        for (let j = 0; j < points.length - 1; j++) {
            sum += (points[j][0] - ox) * (points[j + 1][1] - oy) - (points[j + 1][0] - ox) * (points[j][1] - oy)
        }
        return total + Math.abs(sum / 2) * (i ? -1 : 1)
    }, 0)
}

// Whether something sent by a page is a polygon's coordinates
function isShape (rings) {
    const isPoint = (p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)
    const isRing = (ring) => Array.isArray(ring) && ring.length >= 4 && ring.every(isPoint)
    return Array.isArray(rings) && rings.length > 0 && rings.every(isRing)
}

// Checks the 2 new parcels sent by the split page and works out their areas, in hectares. The
// areas share out the RPA's area for the parcel, so they always add up to it. null if the shapes
// aren't a split of this parcel.
function splitAreas (parcel, shapes) {
    if (!Array.isArray(shapes) || shapes.length !== 2 || !shapes.every(isShape)) return null
    const at = ringsOf(parcel.geometry)[0][0][1]
    const parts = shapes.map(coordinates => areaOf({ type: 'Polygon', coordinates }, at))
    const whole = areaOf(parcel.geometry, at)
    if (Math.abs(parts[0] + parts[1] - whole) > whole * 0.01) return null
    const first = (parcel.area * parts[0] / (parts[0] + parts[1])).toFixed(4)
    return [first, (parcel.area - first).toFixed(4)]
}

function crossesItself (ring) {
    const side = (a, b, p) => Math.sign((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]))
    const edges = ring.slice(0, -1).map((p, i) => [p, ring[i + 1]])
    return edges.some(([a, b], i) => edges.slice(i + 1).some(([c, d]) =>
        side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0))
}

// The parts of a parcel's old edge that aren't on its new one, as lines
function edgesLeft (before, after, at) {
    const now = edgesOf(after, at)
    return edgesOf(before, at).flatMap(edge => {
        const gone = []
        let from = 0
        joined(now.map(other => overlap(edge, other)).filter(Boolean)).concat([[1, 1]]).forEach(([start, end]) => {
            if ((start - from) * edge.length > TOLERANCE) gone.push(piece(edge, [from, start]))
            from = end
        })
        return gone
    })
}

// The edges of a parcel that are outside a shape, as lines
function edgesOutside (geometry, shape, at) {
    const cuts = edgesOf(shape, at)
    // A point is inside if a line going east from it crosses the shape's edges an odd number of times
    const inside = ([x, y]) => cuts.filter(({ a, b }) =>
        (a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]).length % 2 === 1
    return edgesOf(geometry, at).flatMap(edge => {
        const [dx, dy] = [edge.b[0] - edge.a[0], edge.b[1] - edge.a[1]]
        const stops = [0, 1]
        cuts.forEach(({ a, b }) => {
            const [ex, ey] = [b[0] - a[0], b[1] - a[1]]
            const across = dx * ey - dy * ex
            const t = ((a[0] - edge.a[0]) * ey - (a[1] - edge.a[1]) * ex) / across
            const u = ((a[0] - edge.a[0]) * dy - (a[1] - edge.a[1]) * dx) / across
            if (t > 0 && t < 1 && u >= 0 && u <= 1) stops.push(t)
        })
        stops.sort((x, y) => x - y)
        return stops.slice(1).map((end, i) => [stops[i], end])
            .filter(([start, end]) => !inside([0, 1].map(i => edge.a[i] + (edge.b[i] - edge.a[i]) * (start + end) / 2)))
            .map(span => piece(edge, span))
    })
}

// What moving a parcel's boundary does. rings are its new coordinates. Returns { error } or:
//   shape         the new coordinates
//   area          the parcel's new area
//   others        the farmer's other parcels that lose land to it: [{ ngc, id, before, after, outline }].
//                 outline is the edge they would have left, without the new boundary, as lines
//   left          how much land would be in none of the farmer's parcels
//   oldBoundary   the parts of the boundary that moved, where they were, as lines
// Land can't be in 2 parcels, so land the new boundary takes in comes off the parcel it was in.
// Areas are in hectares, scaled so that the parcel as it is now has the RPA's area.
function moveBoundary (parcel, rings, parcels) {
    if (!isShape(rings) || rings.some(crossesItself)) return { error: 'Move the boundary on the map, then select “Done”' }
    const at = ringsOf(parcel.geometry)[0][0][1]
    const shape = { type: 'Polygon', coordinates: rings }
    const feature = (geometry) => ({ type: 'Feature', properties: {}, geometry })
    const size = (geometry) => (geometry.type === 'MultiPolygon' ? geometry.coordinates : [geometry.coordinates])
        .reduce((total, coordinates) => total + areaOf({ coordinates }, at), 0)
    const shared = (a, b) => {
        const both = intersect({ type: 'FeatureCollection', features: [feature(a), feature(b)] })
        return both ? size(both.geometry) : 0
    }
    const boxOf = (geometry) => {
        const points = ringsOf(geometry).flat()
        const [xs, ys] = [0, 1].map(i => points.map(p => p[i]))
        return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
    }
    const box = boxOf(shape)
    const scale = parcel.area / size(parcel.geometry)
    const kept = shared(parcel.geometry, shape) * scale
    const area = size(shape) * scale

    if (kept < MIN_CHANGE) return { error: 'The new boundary must include some of the land that is in the parcel now' }
    if (area - kept < MIN_CHANGE && parcel.area - kept < MIN_CHANGE) return { error: 'Move at least one point on the boundary' }

    const others = []
    for (const other of parcels) {
        const [west, south, east, north] = boxOf(other.geometry)
        if (other.ngc === parcel.ngc || west > box[2] || east < box[0] || south > box[3] || north < box[1]) continue
        // Parcels next to each other can overlap by a sliver in the RPA's data. That isn't a change
        const otherSize = size(other.geometry)
        const taken = (shared(other.geometry, shape) - shared(other.geometry, parcel.geometry)) * other.area / otherSize
        if (taken < MIN_CHANGE) continue
        if (other.area - taken < MIN_CHANGE) {
            return { error: `The new boundary takes in all of ${other.id}. To join parcels, choose “Merge parcels” instead` }
        }
        others.push({
            ngc: other.ngc,
            id: other.id,
            before: other.area,
            after: (other.area - taken).toFixed(4),
            outline: edgesOutside(other.geometry, shape, at)
        })
    }
    const left = parcel.area - kept
    return {
        shape: rings,
        area: area.toFixed(4),
        others,
        left: left < MIN_CHANGE ? null : left.toFixed(4),
        oldBoundary: edgesLeft(parcel.geometry, shape, at)
    }
}

module.exports = { bordersOf, outlineOf, connected, splitAreas, moveBoundary }
