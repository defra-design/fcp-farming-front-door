// OS branding for the OS base maps (Outdoor and Light) on the v18 1.3, 1.3.1, 1.3.2 and
// ur-1 map pages, following https://docs.os.uk/os-apis/core-concepts/os-api-branding:
// the OS logo on the map and a copyright statement with links to OS's terms and to
// report an error. Spread into a mapStyles entry (...window.osMapBranding) so the map
// shows them only while that style is on; Satellite keeps its own Esri credit.
//
// The logo is the full-colour version from github.com/OrdnanceSurvey/os-api-branding.
// OS says not to use it on satellite or photographic maps, so it never goes on Satellite.
;(function () {
  var newTab = '<span class="govuk-visually-hidden"> (opens in new tab)</span>'
  window.osMapBranding = {
    attribution:
      'Contains OS data © Crown copyright and database rights ' + new Date().getFullYear() +
      ' | <a href="https://osdatahub.os.uk/legal/apiTermsConditions" target="_blank" rel="noopener noreferrer">Terms' + newTab + '</a>' +
      ' | <a href="https://www.ordnancesurvey.co.uk/contact-us/error" target="_blank" rel="noopener noreferrer">Report an error' + newTab + '</a>',
    // OS asks for the statement on every screen size; the map hides attribution on mobile by default
    showAttributionOnMobile: true,
    logo: '/public/images/os/os-logo-maps.svg',
    logoAltText: 'Ordnance Survey'
  }
})()
