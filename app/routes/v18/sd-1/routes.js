const crypto = require('crypto');
const { loadHolding, loadBorders } = require('../../../data/v18-sd-1-holding.js');
const { outlineOf, connected, splitAreas, moveBoundary } = require('../../../data/v18-sd-1-geometry.js');

// Speculative design 1: one place for the changes a farmer can make to their land.
// Changes: land cover, merge parcels, split a parcel, move a boundary, and transfer or remove land.
// Each has its own page for step 3 (transfer has 2); the other steps, the confirmation and tracking
// are shared. The business taking on land has to accept it, on the respond page.
module.exports = function (router, _myData) {

    var version = "v18/sd-1";
    var base = '/' + version;

    // Test holding: 33 parcels, 26 with a single land cover. ?sbi=<9 digits> swaps it.
    // Pages show the SBI in use, with a made-up business name.
    var DEFAULT_SBI = '106332870'

    // Start loading it now, as the RPA is slow, so it is ready for the first visit
    loadHolding(DEFAULT_SBI).catch(() => {})

    // Changing the land cover of part of a parcel isn't possible in the existing service, so only
    // land covers that can fill a whole parcel are offered. Names match the RPA's.
    var NEW_COVERS = ['Arable Land', 'Land Lying Fallow', 'Permanent Crops', 'Permanent Grassland', 'Temporary Grass', 'Woodland']

    var CHANGES = {
        cover: 'Change a land cover',
        merge: 'Merge parcels',
        split: 'Split a parcel',
        boundary: 'Change a boundary',
        transfer: 'Transfer or remove land'
    }

    // The page for step 3 of each change that is built
    var CHANGE_PAGES = { cover: 'change-land-cover', merge: 'merge', split: 'split', boundary: 'boundary', transfer: 'transfer' }

    // Why land is leaving the holding
    var TRANSFERS = { sale: 'Sold or given away', lease: 'Leased to another business', remove: 'Removed without a transfer' }

    // The made-up business that can take on land. Any other SBI isn't recognised
    var RECEIVER = { businessName: 'Hill Top Farm', sbiDisplay: '987654321', user: { name: 'Helen Marsh' } }

    var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

    // Answers are kept in memory, under this version's own cookie, not in the kit's session. The kit
    // saves sessions to files, and a request that reads one while it is being saved (map pages make
    // lots of requests at once) makes the kit delete it, losing the answers. Restarting the
    // prototype clears them, and so does Sign out.
    var COOKIE = 'v18-sd-1'
    var KEEP_ANSWERS_FOR = 4 * 60 * 60 * 1000
    var visits = new Map()

    function newVisit (sbi) {
        return { sbi: sbi || DEFAULT_SBI, draft: {}, requests: [] }
    }

    function answersFor (req, res) {
        var now = Date.now()
        visits.forEach(function (visit, id) {
            if (now - visit.usedAt > KEEP_ANSWERS_FOR) visits.delete(id)
        })
        var found = (req.headers.cookie || '').match(new RegExp('(?:^|; )' + COOKIE + '=([0-9a-f-]{36})'))
        var id = found && visits.has(found[1]) ? found[1] : crypto.randomUUID()
        if (!visits.has(id)) {
            visits.set(id, { answers: newVisit() })
            res.cookie(COOKIE, id, { path: base, httpOnly: true, sameSite: 'lax' })
        }
        visits.get(id).usedAt = now
        return visits.get(id)
    }

    // The parcels for the map
    router.get(base + '/parcels.json', withAnswers, async function (req, res) {
        try {
            var parcels = await loadHolding(req.sd1.sbi)
            res.json({
                type: 'FeatureCollection',
                features: parcels.map(p => ({ type: 'Feature', properties: { ngc: p.ngc, id: p.id }, geometry: p.geometry })),
                borders: loadBorders(parcels)
            })
        } catch (err) {
            res.sendStatus(503)
        }
    })

    function withAnswers (req, res, next) {
        delete req.session
        var visit = answersFor(req, res)
        var sbi = (req.query.sbi || '').toString()
        if (req.query.r) visit.answers = newVisit()
        if (/^\d{9}$/.test(sbi) && sbi !== visit.answers.sbi) visit.answers = newVisit(sbi)
        req.sd1 = visit.answers
        req.startAgain = function () { req.sd1 = visit.answers = newVisit() }
        res.locals.myData = { businessName: 'Agile Farm Ltd', sbiDisplay: req.sd1.sbi }
        next()
    }

    router.all(base + '/{*splat}', withAnswers)

    // Loads the holding, then runs the page. If the RPA data can't be reached, says so.
    function withHolding (page) {
        return async function (req, res) {
            var parcels
            try {
                parcels = await loadHolding(req.sd1.sbi)
            } catch (err) {
                console.error('v18/sd-1: could not load the holding.', err.message)
                // Don't leave people stuck on an SBI that doesn't load
                if (req.sd1.sbi !== DEFAULT_SBI) req.startAgain()
                return res.status(503).render(version + '/problem')
            }
            page(req, res, parcels)
        }
    }

    // As withHolding, but the page needs a selected parcel. Anyone without one starts again.
    function withParcel (page) {
        return withHolding(function (req, res, parcels) {
            var parcel = parcels.find(p => p.ngc === req.sd1.draft.ngc)
            if (!parcel) return res.redirect(base + '/select-land')
            page(req, res, parcel, parcels)
        })
    }

    // As withParcel, for the pages after choosing a change that is built. type limits it to one
    function withChange (type, page) {
        return withParcel(function (req, res, parcel, parcels) {
            var change = req.sd1.draft.change
            var wrongChange = type ? change !== type : !CHANGE_PAGES[change]
            if (wrongChange || (change === 'cover' && parcel.covers.length !== 1)) return res.redirect(base + '/describe')
            page(req, res, parcel, parcels)
        })
    }

    function text (value) {
        return (value === undefined || value === null ? '' : value).toString().trim()
    }

    // GOV.UK error summary items from { field: message }
    function errorList (errors) {
        return Object.keys(errors).map(field => ({ text: errors[field], href: '#' + field }))
    }

    // Reads the date question (_date-question.html) into values, adding any error to errors.
    // what is how the errors name the date, such as "Date the land cover changed"
    function readDate (req, what, values, errors) {
        ;['day', 'month', 'year'].forEach(part => { values[part] = text(req.body['sd-changed-' + part]) })
        var missing = ['day', 'month', 'year'].filter(part => !values[part])
        if (missing.length === 3) {
            errors['sd-changed-day'] = 'Enter the ' + what[0].toLowerCase() + what.slice(1)
            return
        }
        if (missing.length) {
            errors['sd-changed-' + missing[0]] = what + ' must include a ' + missing.join(' and ')
            return
        }
        var [day, month, year] = [values.day, values.month, values.year].map(Number)
        var date = new Date(year, month - 1, day)
        if (!/^\d{4}$/.test(values.year) || date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
            errors['sd-changed-day'] = what + ' must be a real date'
        } else if (date > new Date()) {
            errors['sd-changed-day'] = what + ' must be today or in the past'
        } else {
            values.dateText = day + ' ' + MONTHS[month - 1] + ' ' + year
        }
    }

    function hectares (value) {
        return Number(value).toFixed(4) + '\u00a0ha'
    }

    // What the check and track pages say and show for a finished change: { title, rows, map, missing }.
    // A row with a field can be changed there: a field on the change's page, or 'page#field'.
    // missing is true if step 3 isn't answered yet, or the page to go to if step 3 has more than one.
    // A transfer also gives subject (what to call its parcels), warning and backTo
    function describeChange (draft, parcel, parcels) {
        var page = CHANGE_PAGES[draft.change]
        var row = (key, value, field) => ({ key: key, lines: [].concat(value), href: field && (field.includes('#') ? field : page + '#' + field) })

        if (draft.change === 'cover') {
            return {
                missing: !draft.newCover || !draft.dateText,
                title: 'Change a land cover',
                rows: [
                    row('Area changed', 'Whole parcel, ' + hectares(parcel.area)),
                    row('Before', parcel.covers[0]),
                    row('After', draft.newCover, 'sd-new-cover'),
                    row('Date changed', draft.dateText, 'sd-changed-day'),
                    row('Evidence', draft.evidence || 'Not provided', 'sd-evidence')
                ],
                map: { selected: parcel.ngc, label: parcel.covers[0], after: { newCover: draft.newCover } }
            }
        }

        if (draft.change === 'merge') {
            var group = [parcel].concat((draft.mergeWith || []).map(ngc => parcels.find(p => p.ngc === ngc)).filter(Boolean))
            var covers = {}
            group.forEach(p => Object.keys(p.coverAreas).forEach(name => {
                covers[name] = (covers[name] || 0) + p.coverAreas[name]
            }))
            return {
                missing: group.length < 2 || !draft.dateText,
                title: 'Merge parcels',
                rows: [
                    row('Merge with', group.slice(1).map(p => p.id), 'merge-list'),
                    row('New parcel', hectares(group.reduce((sum, p) => sum + Number(p.area), 0))),
                    row('Land cover', Object.keys(covers).sort().map(name => name + ', ' + hectares(covers[name]))),
                    row('Date changed', draft.dateText, 'sd-changed-day')
                ],
                map: {
                    selected: parcel.ngc,
                    picked: group.slice(1).map(p => p.ngc),
                    labelIds: true,
                    after: { outline: outlineOf(group) }
                }
            }
        }

        if (draft.change === 'boundary') {
            var boundary = draft.boundary || { others: [] }
            var rows = [
                row('Area before', hectares(parcel.area)),
                row('Area after', hectares(boundary.area), 'boundary-areas')
            ]
            if (boundary.others.length) {
                rows.push(row('Your other parcels', boundary.others.map(p => p.id + ': ' + hectares(p.before) + ' to ' + hectares(p.after))))
            }
            if (boundary.left) rows.push(row('No longer in your parcels', hectares(boundary.left)))
            return {
                missing: !draft.boundary || !draft.why || !draft.dateText,
                title: 'Change a boundary',
                rows: rows.concat([
                    row('Reason', draft.why, 'sd-why'),
                    row('Date changed', draft.dateText, 'sd-changed-day')
                ]),
                map: { selected: parcel.ngc, after: { shape: boundary.shape, oldBoundary: boundary.oldBoundary, others: boundary.others } }
            }
        }

        if (draft.change === 'transfer') {
            var leaving = parcels.filter(p => (draft.leaving || []).includes(p.ngc))
            var toBusiness = draft.what !== 'remove'
            var details = 'transfer-details#'
            var parcelRow = row(leaving.length === 1 ? 'Parcel' : 'Parcels',
                leaving.map(p => p.id + ', ' + (p.covers.join(', ') || 'Not recorded') + ', ' + hectares(p.area)), 'leaving-list')
            return {
                missing: !leaving.length ? 'transfer' : (!TRANSFERS[draft.what] || (toBusiness && !draft.toSbi) || !draft.dateText) && 'transfer-details',
                title: toBusiness ? 'Transfer land' : 'Remove land',
                subject: leaving.length === 1 ? leaving[0].id : leaving.length + ' parcels',
                // Whether leased land comes off the holding isn't known yet, so pages don't say
                warning: draft.what !== 'lease' && 'This land will be taken off your holding if your request is approved.',
                backTo: 'transfer-details',
                rows: [
                    parcelRow,
                    row('Total area', hectares(leaving.reduce((sum, p) => sum + Number(p.area), 0)))
                ].concat(
                    row('Reason', TRANSFERS[draft.what], details + 'sd-what'),
                    toBusiness ? row('To', 'SBI ' + draft.toSbi, details + 'sd-to-sbi') : [],
                    row(toBusiness ? 'Date transferred' : 'Date removed', draft.dateText, details + 'sd-changed-day')
                ),
                map: { selected: null, picked: leaving.map(p => p.ngc), after: { leaving: true } }
            }
        }

        return {
            missing: !draft.parts || !draft.dateText,
            title: 'Split a parcel',
            rows: [
                row('Area before', hectares(parcel.area)),
                row('New parcels', (draft.partAreas || []).map((area, i) => (i + 1) + ': ' + hectares(area)), 'split-areas'),
                row('Date changed', draft.dateText, 'sd-changed-day')
            ],
            map: { selected: parcel.ngc, after: { parts: draft.parts } }
        }
    }

    function findRequest (req) {
        var requests = req.sd1.requests
        return requests.find(r => r.reference === req.query.request) || requests[requests.length - 1]
    }

    router.get(base, function (req, res) { res.redirect(base + '/select-land') })
    router.get(base + '/index', function (req, res) { res.redirect(base + '/select-land') })
    router.get(base + '/sign-out', function (req, res) {
        req.startAgain()
        res.redirect(base + '/select-land')
    })

    // 1. Select land
    router.get(base + '/select-land', withHolding(function (req, res, parcels) {
        var selected = parcels.find(p => p.ngc === (req.query.parcel || req.sd1.draft.ngc))
        res.render(version + '/select-land', { parcels: parcels, selected: selected, errors: [] })
    }))

    router.post(base + '/select-land', withHolding(function (req, res, parcels) {
        var selected = parcels.find(p => p.ngc === text(req.body['sd-parcel']))
        if (!selected) {
            return res.render(version + '/select-land', {
                parcels: parcels,
                errors: errorList({ 'parcel-filter': 'Select a land parcel' })
            })
        }
        // A different parcel means different answers
        if (selected.ngc !== req.sd1.draft.ngc) req.sd1.draft = { ngc: selected.ngc }
        res.redirect(base + '/describe')
    }))

    // 2. Describe
    router.get(base + '/describe', withParcel(function (req, res, parcel) {
        res.render(version + '/describe', { parcel: parcel, change: req.sd1.draft.change, errors: {}, errorList: [] })
    }))

    router.post(base + '/describe', withParcel(function (req, res, parcel) {
        var change = text(req.body['sd-change'])
        // Viewing isn't a change, so any answers so far are kept
        if (change === 'view') return res.redirect(base + '/view-parcel')
        if (!CHANGES[change]) {
            var errors = { 'sd-change': 'Select what you want to do' }
            return res.render(version + '/describe', { parcel: parcel, errors: errors, errorList: errorList(errors) })
        }
        // A different change means different answers
        if (change !== req.sd1.draft.change) req.sd1.draft = { ngc: parcel.ngc, change: change }
        if (!CHANGE_PAGES[change]) return res.redirect(base + '/not-built')
        if (change === 'cover' && parcel.covers.length !== 1) return res.redirect(base + '/several-land-covers')
        res.redirect(base + '/' + CHANGE_PAGES[change])
    }))

    // View land, from step 2. Only shows the parcel, so it isn't one of the CHANGES
    router.get(base + '/view-parcel', withParcel(function (req, res, parcel) {
        res.render(version + '/view-parcel', {
            parcel: parcel,
            covers: parcel.covers.map(name => ({ name: name, area: parcel.coverAreas[name].toFixed(4) }))
        })
    }))

    router.get(base + '/not-built', withParcel(function (req, res, parcel) {
        res.render(version + '/not-built', { parcel: parcel, changeName: CHANGES[req.sd1.draft.change] })
    }))

    router.get(base + '/several-land-covers', withParcel(function (req, res, parcel) {
        res.render(version + '/several-land-covers', { parcel: parcel })
    }))

    // 3. Change land cover
    function renderChange (res, parcel, values, errors) {
        res.render(version + '/change-land-cover', {
            parcel: parcel,
            newCovers: NEW_COVERS.filter(name => name !== parcel.covers[0]),
            values: values,
            errors: errors,
            errorList: errorList(errors)
        })
    }

    router.get(base + '/change-land-cover', withChange('cover', function (req, res, parcel) {
        renderChange(res, parcel, req.sd1.draft, {})
    }))

    router.post(base + '/change-land-cover', withChange('cover', function (req, res, parcel) {
        var draft = req.sd1.draft
        var values = {
            newCover: text(req.body['sd-new-cover']),
            // The form isn't multipart, so only the file's name is sent. Nothing is uploaded.
            evidence: text(req.body['sd-evidence']) || draft.evidence
        }

        var errors = {}
        if (!NEW_COVERS.includes(values.newCover) || values.newCover === parcel.covers[0]) {
            errors['sd-new-cover'] = 'Select the new land cover'
        }
        readDate(req, 'Date the land cover changed', values, errors)
        if (Object.keys(errors).length) return renderChange(res, parcel, values, errors)

        Object.assign(draft, values)
        res.redirect(base + '/check')
    }))

    // 3. Merge parcels
    // Every parcel that can be reached from this one through parcels that touch. The page shows
    // the ones that touch what is ticked so far, so a third parcel can join on to the second
    function renderMerge (res, parcel, parcels, values, errors) {
        var borders = loadBorders(parcels)
        var reachable = connected(parcel.ngc, parcels.map(p => p.ngc), borders)
        var group = [parcel.ngc].concat(values.mergeWith || [])
        var touchesGroup = (ngc) => borders.some(({ a, b }) => (a === ngc && group.includes(b)) || (b === ngc && group.includes(a)))
        res.render(version + '/merge', {
            parcel: parcel,
            choices: parcels.filter(p => p.ngc !== parcel.ngc && reachable.has(p.ngc)).map(p => ({
                ngc: p.ngc,
                id: p.id,
                area: p.area,
                covers: p.covers,
                coverAreas: p.coverAreas,
                ticked: group.includes(p.ngc),
                shown: touchesGroup(p.ngc)
            })),
            values: values,
            errors: errors,
            errorList: errorList(errors)
        })
    }

    router.get(base + '/merge', withChange('merge', function (req, res, parcel, parcels) {
        renderMerge(res, parcel, parcels, req.sd1.draft, {})
    }))

    router.post(base + '/merge', withChange('merge', function (req, res, parcel, parcels) {
        var known = parcels.map(p => p.ngc)
        var ticked = [].concat(req.body['sd-merge-with'] || []).map(text).filter(ngc => known.includes(ngc) && ngc !== parcel.ngc)
        var values = { mergeWith: ticked }
        var errors = {}
        if (!ticked.length) {
            errors['merge-list'] = 'Select at least one parcel to merge with'
        } else if (connected(parcel.ngc, ticked, loadBorders(parcels)).size !== ticked.length + 1) {
            errors['merge-list'] = 'Select parcels that touch each other'
        }
        readDate(req, 'Date the parcels merged', values, errors)
        if (Object.keys(errors).length) return renderMerge(res, parcel, parcels, values, errors)
        Object.assign(req.sd1.draft, values)
        res.redirect(base + '/check')
    }))

    // 3. Split a parcel
    function renderSplit (res, parcel, values, errors) {
        res.render(version + '/split', { parcel: parcel, values: values, errors: errors, errorList: errorList(errors) })
    }

    router.get(base + '/split', withChange('split', function (req, res, parcel) {
        renderSplit(res, parcel, req.sd1.draft, {})
    }))

    router.post(base + '/split', withChange('split', function (req, res, parcel) {
        var values = {}
        var errors = {}
        try {
            values.parts = JSON.parse(text(req.body['sd-parts']))
        } catch (err) { /* nothing drawn */ }
        values.partAreas = splitAreas(parcel, values.parts)
        if (!values.partAreas) {
            values.parts = null
            errors['split-areas'] = 'Draw a line on the map to split the parcel'
        }
        readDate(req, 'Date the parcel was split', values, errors)
        if (Object.keys(errors).length) return renderSplit(res, parcel, values, errors)
        Object.assign(req.sd1.draft, values)
        res.redirect(base + '/check')
    }))

    // 3. Move a boundary
    function readShape (req) {
        try {
            return JSON.parse(text(req.body['sd-shape']))
        } catch (err) {
            return null     // nothing drawn
        }
    }

    function renderBoundary (res, parcel, values, errors) {
        res.render(version + '/boundary', { parcel: parcel, values: values, errors: errors, errorList: errorList(errors) })
    }

    router.get(base + '/boundary', withChange('boundary', function (req, res, parcel) {
        renderBoundary(res, parcel, req.sd1.draft, {})
    }))

    // The page asks this what a new boundary does, each time one is drawn. Nothing is kept yet
    router.post(base + '/boundary-effect', withChange('boundary', function (req, res, parcel, parcels) {
        res.json(moveBoundary(parcel, readShape(req), parcels))
    }))

    router.post(base + '/boundary', withChange('boundary', function (req, res, parcel, parcels) {
        var values = { why: text(req.body['sd-why']) }
        var errors = {}
        var boundary = moveBoundary(parcel, readShape(req), parcels)
        if (boundary.error) errors['boundary-areas'] = boundary.error
        else values.boundary = boundary
        if (!values.why) errors['sd-why'] = 'Enter why the boundary has changed'
        readDate(req, 'Date the boundary changed', values, errors)
        if (Object.keys(errors).length) return renderBoundary(res, parcel, values, errors)
        Object.assign(req.sd1.draft, values)
        res.redirect(base + '/check')
    }))

    // 3. Transfer or remove land, first page: which parcels. The one selected in step 1 is ticked
    // to start with, but can be unticked
    function renderTransfer (res, parcels, leaving, errors) {
        res.render(version + '/transfer', {
            // Ticked ones first, as the list can be long
            choices: parcels.map(p => ({ ngc: p.ngc, id: p.id, area: p.area, covers: p.covers, ticked: leaving.includes(p.ngc) }))
                .sort((a, b) => b.ticked - a.ticked),
            leaving: leaving,
            errors: errors,
            errorList: errorList(errors)
        })
    }

    router.get(base + '/transfer', withChange('transfer', function (req, res, parcel, parcels) {
        renderTransfer(res, parcels, req.sd1.draft.leaving || [parcel.ngc], {})
    }))

    router.post(base + '/transfer', withChange('transfer', function (req, res, parcel, parcels) {
        var ticked = [].concat(req.body['sd-leaving'] || []).map(text)
        var leaving = parcels.map(p => p.ngc).filter(ngc => ticked.includes(ngc))
        if (!leaving.length) return renderTransfer(res, parcels, [], { 'leaving-list': 'Select at least one parcel' })
        req.sd1.draft.leaving = leaving
        res.redirect(base + '/transfer-details')
    }))

    // Second page: what is happening to them
    function renderTransferDetails (res, leaving, values, errors) {
        res.render(version + '/transfer-details', { leaving: leaving, values: values, errors: errors, errorList: errorList(errors) })
    }

    // As withChange, once the parcels have been chosen
    function withLeaving (page) {
        return withChange('transfer', function (req, res, parcel, parcels) {
            var leaving = parcels.filter(p => (req.sd1.draft.leaving || []).includes(p.ngc))
            if (!leaving.length) return res.redirect(base + '/transfer')
            page(req, res, leaving)
        })
    }

    router.get(base + '/transfer-details', withLeaving(function (req, res, leaving) {
        renderTransferDetails(res, leaving, req.sd1.draft, {})
    }))

    router.post(base + '/transfer-details', withLeaving(function (req, res, leaving) {
        var values = { what: text(req.body['sd-what']), toSbi: [].concat(req.body['sd-to-sbi']).map(text).filter(Boolean).slice(0, 1).join('').replace(/\s/g, '') }
        var errors = {}
        if (!TRANSFERS[values.what]) {
            errors['sd-what'] = 'Select what is happening to the land'
        } else if (values.what !== 'remove') {
            if (!values.toSbi) errors['sd-to-sbi'] = 'Enter the SBI of the business taking on the land'
            else if (!/^\d{9}$/.test(values.toSbi)) errors['sd-to-sbi'] = 'SBI must be 9 numbers'
            else if (values.toSbi === req.sd1.sbi) errors['sd-to-sbi'] = 'Enter the SBI of a different business. This one is yours'
            else if (values.toSbi !== RECEIVER.sbiDisplay) errors['sd-to-sbi'] = 'We do not recognise this SBI. Check the number and try again'
        } else {
            values.toSbi = ''
        }
        readDate(req, 'Date this happened', values, errors)
        if (Object.keys(errors).length) return renderTransferDetails(res, leaving, values, errors)
        Object.assign(req.sd1.draft, values)
        res.redirect(base + '/check')
    }))

    // 4. Check
    function pageMissing (draft, change) {
        return typeof change.missing === 'string' ? change.missing : CHANGE_PAGES[draft.change]
    }

    function renderCheck (res, parcel, draft, change, errors) {
        res.render(version + '/check', {
            parcel: parcel,
            changeName: CHANGES[draft.change],
            backTo: change.backTo || CHANGE_PAGES[draft.change],
            change: change,
            errors: errors,
            errorList: errorList(errors)
        })
    }

    router.get(base + '/check', withChange(null, function (req, res, parcel, parcels) {
        var draft = req.sd1.draft
        var change = describeChange(draft, parcel, parcels)
        if (change.missing) return res.redirect(base + '/' + pageMissing(draft, change))
        renderCheck(res, parcel, draft, change, {})
    }))

    // Sent twice (a double click, or a resubmitted page): the first one counted, so show that
    router.post(base + '/check', function (req, res, next) {
        var sd1 = req.sd1
        if (sd1.draft.ngc || !sd1.requests.length) return next()
        res.redirect(base + '/confirmation?request=' + sd1.requests[sd1.requests.length - 1].reference)
    })

    router.post(base + '/check', withChange(null, function (req, res, parcel, parcels) {
        var sd1 = req.sd1
        var change = describeChange(sd1.draft, parcel, parcels)
        if (change.missing) return res.redirect(base + '/' + pageMissing(sd1.draft, change))
        if (!text(req.body['sd-confirm']).includes('yes')) {
            return renderCheck(res, parcel, sd1.draft, change, { 'sd-confirm': 'Confirm that these details are correct' })
        }
        var today = new Date()
        var reference = 'DEMO-' + String(sd1.requests.length + 1).padStart(3, '0')
        sd1.requests.push({
            reference: reference,
            id: change.subject || parcel.id,
            type: sd1.draft.change,
            // Another business has to accept a transfer: waiting, then accepted or declined
            toSbi: sd1.draft.toSbi,
            lease: sd1.draft.what === 'lease',
            answer: sd1.draft.toSbi ? 'waiting' : null,
            title: change.title,
            rows: change.rows,
            map: change.map,
            received: today.getDate() + ' ' + MONTHS[today.getMonth()] + ' ' + today.getFullYear()
        })
        sd1.draft = {}
        res.redirect(base + '/confirmation?request=' + reference)
    }))

    // Confirmation and tracking
    router.get(base + '/confirmation', function (req, res) {
        var request = findRequest(req)
        if (!request) return res.redirect(base + '/select-land')
        res.render(version + '/confirmation', { request: request })
    })

    router.get(base + '/track', function (req, res) {
        var request = findRequest(req)
        if (!request) return res.redirect(base + '/select-land')
        res.render(version + '/track', { request: request })
    })

    // What the business taking on the land sees. In the real service it would sign in and find this;
    // here the confirmation and track pages link to it. It has no map, as a business can't be shown
    // land that isn't linked to its SBI.
    function withTransfer (page) {
        return function (req, res) {
            var request = req.sd1.requests.find(r => r.reference === req.query.request && r.answer)
            if (!request) return res.redirect(base + '/select-land')
            var from = res.locals.myData
            res.locals.myData = RECEIVER
            page(req, res, request, from)
        }
    }

    function renderRespond (res, request, from, values, errors) {
        res.render(version + '/respond', { request: request, from: from, values: values, errors: errors, errorList: errorList(errors) })
    }

    router.get(base + '/respond', withTransfer(function (req, res, request, from) {
        renderRespond(res, request, from, {}, {})
    }))

    router.post(base + '/respond', withTransfer(function (req, res, request, from) {
        // Answered already, such as in another tab: show the answer
        if (request.answer !== 'waiting') return res.redirect(base + '/respond?request=' + request.reference)
        var values = { answer: text(req.body['sd-answer']), why: text(req.body['sd-why-not']) }
        var errors = {}
        if (!['accepted', 'declined'].includes(values.answer)) errors['sd-answer'] = 'Select yes if you accept this land'
        else if (values.answer === 'declined' && !values.why) errors['sd-why-not'] = 'Enter why you do not accept this land'
        if (Object.keys(errors).length) return renderRespond(res, request, from, values, errors)
        var today = new Date()
        request.answer = values.answer
        request.answeredOn = today.getDate() + ' ' + MONTHS[today.getMonth()] + ' ' + today.getFullYear()
        if (values.answer === 'declined') request.whyNot = values.why
        res.redirect(base + '/respond?request=' + request.reference)
    }))

}
