// A business's parcels and their current land covers, for v18/sd-1.
//
// Fetched on the server from the RPA's public WFS.
//
// The RPA takes about 8 seconds for a small holding and 30 for a big one, so a copy is kept for a
// day in the computer's temporary folder. An older copy is used if the RPA can't be reached. A
// failed fetch isn't kept, so reloading the page tries again.

const fs = require('fs')
const os = require('os')
const path = require('path')
const { bordersOf } = require('./v18-sd-1-geometry.js')

const WFS = 'https://environment.data.gov.uk/data-services/RPA'
const KEEP_FOR = 24 * 60 * 60 * 1000
const holdings = new Map()

async function fetchLayer (layer, sbi) {
    const query = new URLSearchParams({
        version: '2.0.0',
        request: 'GetFeature',
        typeNames: 'RPA:' + layer,
        cql_filter: 'SBI=' + sbi,
        srsname: 'EPSG:4326',
        outputFormat: 'application/json'
    })
    const response = await fetch(`${WFS}/${layer}/wfs?${query}`, { signal: AbortSignal.timeout(60000) })
    if (!response.ok) throw new Error(`RPA ${layer} returned ${response.status}`)
    return (await response.json()).features || []
}

async function fetchHolding (sbi) {
    const [parcels, covers] = await Promise.all([fetchLayer('LandParcels', sbi), fetchLayer('LandCovers', sbi)])

    // ngc is a parcel's SHEET_ID + PARCEL_ID, the key the other v18 pages use
    const ngcOf = (f) => f.properties.SHEET_ID + f.properties.PARCEL_ID
    const coversByNgc = {}      // { ngc: { land cover: hectares } }
    covers.forEach(f => {
        const areas = coversByNgc[ngcOf(f)] || (coversByNgc[ngcOf(f)] = {})
        const name = f.properties.DESCRIPTION || 'Undefined'
        areas[name] = (areas[name] || 0) + parseFloat(f.properties.AREA_HA)
    })

    return parcels.map(f => ({
        ngc: ngcOf(f),
        id: f.properties.SHEET_ID + ' ' + f.properties.PARCEL_ID,
        area: parseFloat(f.properties.AREA_HA).toFixed(4),
        covers: Object.keys(coversByNgc[ngcOf(f)] || {}).sort(),
        coverAreas: coversByNgc[ngcOf(f)] || {},
        geometry: f.geometry
    })).sort((a, b) => a.ngc.localeCompare(b.ngc))
}

const copyPath = (sbi) => path.join(os.tmpdir(), `v18-sd-1-holding-2-${sbi}.json`)

function readCopy (sbi) {
    try {
        return JSON.parse(fs.readFileSync(copyPath(sbi), 'utf8'))
    } catch (err) {
        return null
    }
}

async function copyOrFetch (sbi) {
    const copy = readCopy(sbi)
    if (copy && Date.now() - copy.at < KEEP_FOR) return copy.parcels
    try {
        const parcels = await fetchHolding(sbi)
        fs.writeFile(copyPath(sbi), JSON.stringify({ at: Date.now(), parcels }), () => {})
        return parcels
    } catch (err) {
        if (copy) return copy.parcels
        throw err
    }
}

function loadHolding (sbi) {
    // The SBI goes into the WFS filter and a file name, so only ever let 9 digits through
    if (!/^\d{9}$/.test(sbi)) return Promise.reject(new Error('Not an SBI'))
    if (!holdings.has(sbi)) {
        const parcels = copyOrFetch(sbi)
        holdings.set(sbi, parcels)
        parcels.catch(() => holdings.delete(sbi))
    }
    return holdings.get(sbi)
}

// Which of the holding's parcels touch: [{ a, b, lines }]. Worked out once
const borders = new WeakMap()
function loadBorders (parcels) {
    if (!borders.has(parcels)) borders.set(parcels, bordersOf(parcels))
    return borders.get(parcels)
}

module.exports = { loadHolding, loadBorders }
