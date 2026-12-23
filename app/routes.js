//
// For guidance on how to create routes see:
// https://prototype-kit.service.gov.uk/docs/create-routes
//

const fs = require('fs')
const path = require('path')
const govukPrototypeKit = require('govuk-prototype-kit')
const router = govukPrototypeKit.requests.setupRouter()

// Secrets such as OS_API_KEY live in a git-ignored .env file in the project root
// (copy .env.example). The kit doesn't load .env itself.
const envFile = path.join(__dirname, '..', '.env')
if (fs.existsSync(envFile)) process.loadEnvFile(envFile)

// Add your routes here


//
//Using 'myData' as a custom overarching object to contain all user entered data. e.g. on a page 'myData.mobNumberPers'
//
//Using this instead of the built in 'data' object because of a bug with that. Bug = When posting a page, values set in the post in routes are not available immediately on the page if you render that same page from the post. If you refresh the page, the values that were set on 'data' are then available. This means we can't prototype things like error validation on pages properly. Until that bug is fixed we will use this method.
var _myData = {
    "nameTitlePers": "",
    "nameFirstPers": "Alfred",
    "nameMiddlePers": "",
    "nameLastPers": "Waldron",
    "namePers": "Alfred Waldron",
    "dobDayPers": "2",
    "dobMonthPers": "11",
    "dobYearPers": "1970",
    "address1Pers": "10 Skirbeck Way",
    "address2Pers": "",
    "addressCityPers": "Maidstone",
    "addressCountyPers": "",
    "addressPostcodePers": "SK22 1DL",
    "addressCountryPers": "United Kingdom",
    "telNumberPers": "01632 960000",
    "mobNumberPers": "07700 900 967",
    "emailPers": "alfredwaldron@email.com",

    "nameBus": "Agile Farm Ltd",
    "address1Bus": "10 Skirbeck Way",
    "address2Bus": "",
    "addressCityBus": "Maidstone",
    "addressCountyBus": "",
    "addressPostcodeBus": "SK22 1DL",
    "addressCountryBus": "United Kingdom",
    "telNumberBus": "01632 960000",
    "mobNumberBus": "07700 900 967",
    "emailBus": "agilefarmsrus25@gmail.com",
    "typeBus": "Farmer",
    "legalBus": "Sole proprietorship",
    "legalCHRNBus": "",
    "legalCCRNBus": "",
    "vatBus": "",
    "bankNameBus": "Alfred Waldron",
    "bankSortBus": "123456",
    "bankAccountBus": "12345678",
    "bankRollBus": "",
    "bankCountryCode": "",

    "cookiesFunctional": "No",
    "cookiesAnalytics": "No",

    "includeValidation": "true", //used to show either the prototype as internal user or external user
    "view": "ext", //used to show either the prototype as internal user or external user
    "bank": "filled",
    "rollNumber": "no",
    "regBus" : "true", // used to display the business list with businesses - or not
    "access" : "full",
    "permissionsMVP" : "full",
    "addNumberBus" : "full",
    "addNumberPers" : "full",
    "addDOBPers" : "full",
    "filesUploaded" : "empty",
    "newToFileUpload" : "no",
    "upliftSucessBus" : "no",
    "upliftSucessPers" : "no",
    "permissionsPath" : "happy", // used to show unhappy paths were set
    "integrationPath" : "default", // used to show unhappy paths were set
    "emailValidationPath" : "false", // used to show unhappy paths were set
    "intSearchType": "all" //used to show default tab displayed on internal search results page
}

router.post('/which-service-answer', function(request, response) {

    var country = request.session.data['whichService']
    if (country == "whichRPS"){
        response.redirect("/to-be/v3/rps/sign-in")
    } else {
        response.redirect("/to-be/v3/start/sign-in")
    }
})

router.get('/satellite-style.json', function (req, res) {
    res.setHeader('Content-Type', 'application/json')
    res.send(JSON.stringify({
        "version": 8,
        "name": "Satellite",
        "sources": {
            "satellite": {
                "type": "raster",
                "tiles": [
                    "https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
                ],
                "tileSize": 256,
                "attribution": "Esri, Maxar, Earthstar Geographics, and the GIS User Community",
                "scheme": "xyz"
            }
        },
        "layers": [
            { "id": "satellite-layer", "type": "raster", "source": "satellite", "minzoom": 0, "maxzoom": 22 }
        ]
    }))
})

// OS Maps API (raster) base maps for v18 1.3, 1.3.1, 1.3.2 and ur-1.
// The browser only talks to these routes; the server adds OS_API_KEY when it fetches
// the tiles from OS, so the key never reaches the page, the style or the tile URLs.
const OS_MAP_STYLES = { outdoor: 'Outdoor_3857', light: 'Light_3857' }
const OS_ATTRIBUTION = 'Contains OS data © Crown copyright and database rights ' + new Date().getFullYear()
let osKeyWarned = false

function osApiKey (res) {
    const key = process.env.OS_API_KEY
    if (!key) {
        if (!osKeyWarned) {
            console.warn('OS_API_KEY is not set, so OS base maps will not load. Add it to .env (see .env.example).')
            osKeyWarned = true
        }
        res.sendStatus(503)
    }
    return key
}

Object.entries(OS_MAP_STYLES).forEach(function ([name, layer]) {
    router.get('/os-' + name + '-style.json', function (req, res) {
        res.json({
            version: 8,
            name: 'OS ' + name,
            sources: {
                os: {
                    type: 'raster',
                    // ?tiles=off: the v18/ur-1 error states preview of OS maps failing to load
                    tiles: [(req.query.tiles === 'off' ? '/os-maps-off/' : '/os-maps/') + layer + '/{z}/{x}/{y}.png'],
                    tileSize: 256,
                    maxzoom: 20,
                    attribution: OS_ATTRIBUTION
                }
            },
            layers: [
                { id: 'os-layer', type: 'raster', source: 'os' }
            ]
        })
    })
})

router.get('/os-maps-off/{*splat}', function (req, res) {
    res.sendStatus(503)
})

router.get('/os-maps/:layer/:z/:x/:y.png', async function (req, res) {
    const { layer, z, x, y } = req.params
    if (!Object.values(OS_MAP_STYLES).includes(layer)) return res.sendStatus(404)
    if (![z, x, y].every(n => /^\d+$/.test(n)) || Number(z) > 20) return res.sendStatus(400)
    const key = osApiKey(res)
    if (!key) return
    try {
        // The key goes in a header, not the query string, so it can't end up in a logged URL
        const upstream = await fetch(`https://api.os.uk/maps/raster/v1/zxy/${layer}/${z}/${x}/${y}.png`, {
            headers: { key }
        })
        if (!upstream.ok) return res.sendStatus(upstream.status)
        res.set('Content-Type', upstream.headers.get('content-type') || 'image/png')
        res.set('Cache-Control', 'public, max-age=86400')
        res.send(Buffer.from(await upstream.arrayBuffer()))
    } catch (err) {
        res.sendStatus(502)
    }
})

require('./routes/v6/routes.js')(router);
require('./routes/v7/routes.js')(router,JSON.parse(JSON.stringify(_myData)));
require('./routes/v8/routes.js')(router,JSON.parse(JSON.stringify(_myData)));
require('./routes/v9/routes.js')(router,JSON.parse(JSON.stringify(_myData)));
require('./routes/v10/routes.js')(router,JSON.parse(JSON.stringify(_myData)));
require('./routes/v11/routes.js')(router,JSON.parse(JSON.stringify(_myData)));
require('./routes/v14/routes.js')(router,JSON.parse(JSON.stringify(_myData)));
require('./routes/v15-DAL/routes.js')(router,JSON.parse(JSON.stringify(_myData)));
require('./routes/v16/routes.js')(router,JSON.parse(JSON.stringify(_myData)));
require('./routes/MVP/routes.js')(router,JSON.parse(JSON.stringify(_myData)));
require('./routes/MVP-integration/routes.js')(router,JSON.parse(JSON.stringify(_myData)));
require('./routes/AHWP/routes.js')(router,JSON.parse(JSON.stringify(_myData)));
require('./routes/AHWP-v2/routes.js')(router,JSON.parse(JSON.stringify(_myData)));
require('./routes/IAHW/routes.js')(router,JSON.parse(JSON.stringify(_myData)));
require('./routes/v18/1.0/routes.js')(router,JSON.parse(JSON.stringify(_myData)));
require('./routes/v18/1.1/routes.js')(router,JSON.parse(JSON.stringify(_myData)));
require('./routes/v18/1.2/routes.js')(router,JSON.parse(JSON.stringify(_myData)));
require('./routes/v18/1.3/routes.js')(router,JSON.parse(JSON.stringify(_myData)));
require('./routes/v18/1.3.1/routes.js')(router,JSON.parse(JSON.stringify(_myData)));
require('./routes/v18/1.3.2/routes.js')(router,JSON.parse(JSON.stringify(_myData)));
require('./routes/v18/ur-1/routes.js')(router,JSON.parse(JSON.stringify(_myData)));
require('./routes/v18/sd-1/routes.js')(router,JSON.parse(JSON.stringify(_myData)));
