/*!
 * nspanel-cards - Lovelace cards built for the Sonoff NSPanel Pro:
 * the Pro 86 (3.95" 480x480, PX30) and the Pro 120 (4.7" 750x1334, RK3326S).
 * Same Mali-G31, same 2 GB, same Android 8.1 - so every performance rule below
 * holds on both. The 120 is bigger in every direction once density is taken
 * into account, and it rotates.
 *
 * Copyright (c) 2026 Menno van Hout. MIT License: keep this notice in every copy.
 *
 * Cards in this bundle:
 *   custom:nspanel-light-card    brightness, drag anywhere, long-press for more
 *   custom:nspanel-cover-card    position, drag anywhere, long-press for more
 *   custom:nspanel-climate-card  target temperature, same gestures, modes in the sheet
 *   custom:nspanel-media-card    volume on the drag, transport on the face
 *   custom:nspanel-button-card   scenes/scripts/automations, with real press feedback
 *   custom:nspanel-sensor-card   one reading, large
 *   custom:nspanel-sensors-card  two to four readings side by side
 *   custom:nspanel-status-card   doors/windows/locks; quiet unless something is wrong
 *   custom:nspanel-weather-card  current conditions and a short forecast
 *   custom:nspanel-clock-card    time, date, and an optional line from any entity
 *   custom:nspanel-calendar-card what is coming up, coloured by title
 *   custom:nspanel-probe-card    diagnostics - viewport, WebView, CSS support
 *
 * Why this exists: HA's stock sliders and the usual card packs are built for
 * phones with a fast WebView. The NSPanel Pro 86 is a 2018-class Rockchip PX30
 * with 2 GB of RAM and a Mali-G31, so this bundle is written to a strict budget:
 *
 *   - no framework, no LitElement, no dependencies
 *   - the DOM is built once; updates only touch CSS custom properties,
 *     transforms and textContent
 *   - during a drag NO service calls are sent and NO transitions run, so the
 *     fill tracks your finger at compositor speed
 *   - hass updates are diffed down to the attributes each card actually uses
 *   - nothing animates except transform and opacity; no blur, no box-shadow
 *     transitions, no continuous animation
 *
 * Browser baseline: Chromium 108 (the minimum the HA Companion app needs on
 * Android 8.1). That rules out color-mix() and CSS nesting; everything else -
 * flex gap, aspect-ratio, :has, container queries, dvh - is fair game, but this
 * file avoids them where a cheaper construct does the same job.
 *
 * Gestures, and why they are what they are:
 *   tap          toggle
 *   drag up/down adjust, relative to the current value
 *   long-press   full-screen control surface
 *
 * Horizontal drags are deliberately released back to the page on the first
 * move, so a swipe card wrapping these cards keeps working. See _onMove.
 */

const NSPANEL_VERSION = '0.19.0';

console.info(
  `%c NSPANEL-CARDS %c v${NSPANEL_VERSION} `,
  'color:#0b0d10;background:#ffb74a;font-weight:700;border-radius:3px 0 0 3px;padding:2px 6px',
  'color:#ffb74a;background:#0b0d10;border-radius:0 3px 3px 0;padding:2px 6px'
);

/* ================================================================== *
 * helpers
 * ================================================================== */

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

function fireEvent(node, type, detail, options) {
  const o = options || {};
  const event = new Event(type, {
    bubbles: o.bubbles === undefined ? true : o.bubbles,
    cancelable: !!o.cancelable,
    composed: o.composed === undefined ? true : o.composed,
  });
  event.detail = detail === undefined ? {} : detail;
  node.dispatchEvent(event);
  return event;
}

/* The companion app turns this into a real vibration. Silent no-op elsewhere. */
function haptic(node, kind) {
  fireEvent(node, 'haptic', kind || 'light');
}

/* One accent in, two translucent stops out. Kept in JS rather than color-mix()
   because the Chromium 108 baseline predates it. */
/* YAML makes `#` a comment unless it is quoted, so `b74093` is what often
   arrives. tintStops reads that fine; as a CSS value it is nothing at all. */
function cssColor(c) {
  const v = String(c === null || c === undefined ? '' : c).trim();
  return /^([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v) ? `#${v}` : v;
}

function tintStops(hex) {
  const h = String(hex).trim().replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  // Only an unreadable channel falls back: 00 is a value, and `|| 255` turned
  // #0000ff into pale pink behind a blue label.
  const channel = (at, fallback) => {
    const n = parseInt(full.slice(at, at + 2), 16);
    return Number.isNaN(n) ? fallback : n;
  };
  const r = channel(0, 255);
  const g = channel(2, 183);
  const b = channel(4, 74);
  return {
    strong: `rgba(${r},${g},${b},.62)`,
    weak: `rgba(${r},${g},${b},.34)`,
  };
}

/* A light's own colour, made safe to put white text on.
 *
 * The fill is a tint over a dark card, and the card's text sits on top of it.
 * Raw bulb colours break that at both ends: a white or pale light washes the
 * fill out until the text disappears into it, and a saturated blue or deep red
 * is so dark it vanishes against the card instead. So the colour is pulled
 * into a usable luminance band - scaled down when it is too bright, mixed
 * toward white when it is too dark. Hue survives, which is the part that
 * matters: a blue lamp still reads blue.
 */
function readableTint(rgb) {
  let r = clamp(rgb[0], 0, 255);
  let g = clamp(rgb[1], 0, 255);
  let b = clamp(rgb[2], 0, 255);
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  if (lum > 170) {
    const k = 170 / lum;
    r *= k; g *= k; b *= k;
  } else if (lum < 70) {
    // Scaling up cannot help a colour that is already at full channel, so lift
    // it toward white instead. That desaturates, which is the right trade for
    // a deep blue on a near-black card.
    const k = (70 - lum) / (255 - lum);
    r += (255 - r) * k; g += (255 - g) * k; b += (255 - b) * k;
  }
  return [Math.round(r), Math.round(g), Math.round(b)];
}

function isOn(stateObj) {
  return !!stateObj && stateObj.state !== 'off' && stateObj.state !== 'closed' &&
    stateObj.state !== 'unavailable' && stateObj.state !== 'unknown';
}

function isBroken(stateObj) {
  return !stateObj || stateObj.state === 'unavailable' || stateObj.state === 'unknown';
}

function friendly(stateObj, entityId) {
  return (stateObj && stateObj.attributes && stateObj.attributes.friendly_name) ||
    (entityId ? entityId.split('.')[1].replace(/_/g, ' ') : '');
}

/* ================================================================== *
 * Words - English, Nederlands, Deutsch, Čeština
 *
 * Every word a card face, a sheet or the keypad draws, in all four
 * languages side by side, so a missing translation shows up in review rather
 * than at the wall. The wording is the Flutter app's (lib/l10n/strings.dart):
 * the two renderers draw the same configs and should say the same thing.
 * The one deliberate difference is English `not_home`, which stays "Not home"
 * here because that is what this bundle has always said.
 *
 * The language is the Home Assistant user's (hass.locale.language, or the
 * older hass.language), reduced to its base - nl-BE is nl, de_AT is de - and
 * anything that is not one of these four is English. The editor's labels
 * and anything only a developer reads stay English.
 * ================================================================== */

const I18N = {
  en: {
    unavailable: 'Unavailable', unknown: 'Unknown', missing: 'Missing', offline: 'Offline',
    on: 'On', off: 'Off', turnOn: 'Turn on', turnOff: 'Turn off',
    open: 'Open', closed: 'Closed', loading: 'Loading…', ok: 'OK',
    close: 'Close', increase: 'Increase', decrease: 'Decrease',
    // HA's raw state ids, as words. English is exactly what de-slugging gives.
    'state.on': 'On', 'state.off': 'Off', 'state.open': 'Open', 'state.closed': 'Closed',
    'state.opening': 'Opening', 'state.closing': 'Closing',
    'state.unavailable': 'Unavailable', 'state.unknown': 'Unknown',
    'state.home': 'Home', 'state.not_home': 'Not home',
    'state.locked': 'Locked', 'state.unlocked': 'Unlocked', 'state.locking': 'Locking',
    'state.unlocking': 'Unlocking', 'state.jammed': 'Jammed', 'state.idle': 'Idle',
    'state.playing': 'Playing', 'state.paused': 'Paused', 'state.standby': 'Standby',
    'state.buffering': 'Buffering', 'state.cleaning': 'Cleaning', 'state.docked': 'Docked',
    'state.returning': 'Returning', 'state.charging': 'Charging',
    'state.above_horizon': 'Above horizon', 'state.below_horizon': 'Below horizon',
    // dates; Sunday first, as Date.getDay()
    daysShort: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
    daysLong: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
    months: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August',
      'September', 'October', 'November', 'December'],
    longDate: (day, date, month) => `${day} ${date} ${month}`,
    // light
    lightLow: 'Low', lightMid: 'Mid', lightFull: 'Full',
    onPct: (pct) => `On · ${pct}%`,
    // cover
    coverOpening: 'Opening', coverClosing: 'Closing',
    coverPercentOpen: (pct) => `${pct}% open`,
    coverOpen: 'Open', coverStop: 'Stop', coverClose: 'Close',
    coverPresetOpen: 'Open', coverPresetHalf: 'Half', coverPresetShut: 'Shut',
    // climate
    'hvac.heat': 'Heat', 'hvac.cool': 'Cool', 'hvac.heat_cool': 'Auto', 'hvac.auto': 'Auto',
    'hvac.dry': 'Dry', 'hvac.fan_only': 'Fan',
    'action.heating': 'Heating', 'action.cooling': 'Cooling', 'action.drying': 'Drying',
    'action.fan': 'Fan', 'action.idle': 'Idle', 'action.off': 'Off',
    'action.preheating': 'Preheating', 'action.defrosting': 'Defrosting',
    climateNow: (temp) => `Now ${temp}°`,
    climateEco: 'Eco', climateDay: 'Day', climateWarm: 'Warm',
    // media
    mediaNothing: 'Nothing playing', mediaPaused: 'Paused', mediaPlaying: 'Playing',
    mediaPausedLine: (sub) => `Paused · ${sub}`,
    mediaPrevious: 'Previous', mediaPause: 'Pause', mediaPlay: 'Play', mediaNext: 'Next',
    mediaStop: 'Stop',
    // status
    detected: 'Detected', clear: 'Clear', wet: 'Wet', dry: 'Dry', problem: 'Problem',
    allClear: 'All clear',
    // calendar
    calToday: 'Today', calTomorrow: 'Tomorrow', calAllDay: 'All day',
    calUntil: (time) => `until ${time}`, calNothing: 'Nothing coming up',
    shortDate: (day, date, month) => `${day} ${date} ${month}`,
    // buttons, switches, camera
    tapAgain: 'Tap again', run: 'Run', cameraUnavailable: 'Camera unavailable',
    // alarm
    'mode.home': 'Home', 'mode.away': 'Away', 'mode.night': 'Night',
    'mode.custom_bypass': 'Bypass', 'mode.vacation': 'Vacation',
    armIn: (mode) => `Arm ${mode.toLowerCase()}`,
    disarm: 'Disarm', disarmed: 'Disarmed',
    armedHome: 'Armed home', armedAway: 'Armed away', armedNight: 'Armed night',
    armedVacation: 'Armed vacation', armedBypass: 'Armed (bypass)',
    arming: 'Arming…', disarming: 'Disarming…', pending: 'Pending…',
    triggered: 'TRIGGERED',
    changedBy: (who) => `by ${who}`,
    enterCode: 'Enter the code', wrongCode: 'Wrong code',
    // weather: the condition ids that do not survive a naive de-slugging, and
    // the rest, so they can be translated
    wind: 'Wind',
    'cond.clear-night': 'Clear', 'cond.cloudy': 'Cloudy', 'cond.exceptional': 'Severe',
    'cond.fog': 'Fog', 'cond.hail': 'Hail', 'cond.lightning': 'Lightning',
    'cond.lightning-rainy': 'Thunder, rain', 'cond.partlycloudy': 'Partly cloudy',
    'cond.pouring': 'Heavy rain', 'cond.rainy': 'Rainy', 'cond.snowy': 'Snowy',
    'cond.snowy-rainy': 'Sleet', 'cond.sunny': 'Sunny', 'cond.windy': 'Windy',
    'cond.windy-variant': 'Windy',
  },
  nl: {
    unavailable: 'Niet beschikbaar', unknown: 'Onbekend', missing: 'Ontbreekt',
    offline: 'Offline',
    on: 'Aan', off: 'Uit', turnOn: 'Aanzetten', turnOff: 'Uitzetten',
    open: 'Open', closed: 'Gesloten', loading: 'Laden…', ok: 'OK',
    close: 'Sluiten', increase: 'Verhogen', decrease: 'Verlagen',
    'state.on': 'Aan', 'state.off': 'Uit', 'state.open': 'Open', 'state.closed': 'Gesloten',
    'state.opening': 'Gaat open', 'state.closing': 'Gaat dicht',
    'state.unavailable': 'Niet beschikbaar', 'state.unknown': 'Onbekend',
    'state.home': 'Thuis', 'state.not_home': 'Afwezig',
    'state.locked': 'Vergrendeld', 'state.unlocked': 'Ontgrendeld',
    'state.locking': 'Vergrendelen', 'state.unlocking': 'Ontgrendelen',
    'state.jammed': 'Geblokkeerd', 'state.idle': 'Inactief',
    'state.playing': 'Speelt af', 'state.paused': 'Gepauzeerd', 'state.standby': 'Stand-by',
    'state.buffering': 'Bufferen', 'state.cleaning': 'Schoonmaken', 'state.docked': 'Gedockt',
    'state.returning': 'Keert terug', 'state.charging': 'Opladen',
    'state.above_horizon': 'Boven de horizon', 'state.below_horizon': 'Onder de horizon',
    daysShort: ['zo', 'ma', 'di', 'wo', 'do', 'vr', 'za'],
    daysLong: ['zondag', 'maandag', 'dinsdag', 'woensdag', 'donderdag', 'vrijdag', 'zaterdag'],
    months: ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus',
      'september', 'oktober', 'november', 'december'],
    longDate: (day, date, month) => `${day} ${date} ${month}`,
    lightLow: 'Laag', lightMid: 'Half', lightFull: 'Vol',
    onPct: (pct) => `Aan · ${pct}%`,
    coverOpening: 'Gaat open', coverClosing: 'Gaat dicht',
    coverPercentOpen: (pct) => `${pct}% open`,
    coverOpen: 'Openen', coverStop: 'Stop', coverClose: 'Sluiten',
    coverPresetOpen: 'Open', coverPresetHalf: 'Half', coverPresetShut: 'Dicht',
    'hvac.heat': 'Verwarmen', 'hvac.cool': 'Koelen', 'hvac.heat_cool': 'Auto',
    'hvac.auto': 'Auto', 'hvac.dry': 'Drogen', 'hvac.fan_only': 'Ventilator',
    'action.heating': 'Verwarmt', 'action.cooling': 'Koelt', 'action.drying': 'Droogt',
    'action.fan': 'Ventileert', 'action.idle': 'Inactief', 'action.off': 'Uit',
    'action.preheating': 'Voorverwarmen', 'action.defrosting': 'Ontdooien',
    climateNow: (temp) => `Nu ${temp}°`,
    climateEco: 'Eco', climateDay: 'Dag', climateWarm: 'Warm',
    mediaNothing: 'Er speelt niets', mediaPaused: 'Gepauzeerd', mediaPlaying: 'Speelt af',
    mediaPausedLine: (sub) => `Gepauzeerd · ${sub}`,
    mediaPrevious: 'Vorige', mediaPause: 'Pauze', mediaPlay: 'Afspelen', mediaNext: 'Volgende',
    mediaStop: 'Stop',
    detected: 'Gedetecteerd', clear: 'Vrij', wet: 'Nat', dry: 'Droog', problem: 'Probleem',
    allClear: 'Alles in orde',
    calToday: 'Vandaag', calTomorrow: 'Morgen', calAllDay: 'Hele dag',
    calUntil: (time) => `tot ${time}`, calNothing: 'Niets gepland',
    shortDate: (day, date, month) => `${day} ${date} ${month}`,
    tapAgain: 'Tik nogmaals', run: 'Uitvoeren', cameraUnavailable: 'Camera niet beschikbaar',
    'mode.home': 'Thuis', 'mode.away': 'Afwezig', 'mode.night': 'Nacht',
    'mode.custom_bypass': 'Overbruggen', 'mode.vacation': 'Vakantie',
    armIn: (mode) => `${mode} inschakelen`,
    disarm: 'Uitschakelen', disarmed: 'Uitgeschakeld',
    armedHome: 'Ingeschakeld thuis', armedAway: 'Ingeschakeld afwezig',
    armedNight: 'Ingeschakeld nacht', armedVacation: 'Ingeschakeld vakantie',
    armedBypass: 'Ingeschakeld (overbrugd)',
    arming: 'Inschakelen…', disarming: 'Uitschakelen…', pending: 'In afwachting…',
    triggered: 'ALARM',
    changedBy: (who) => `door ${who}`,
    enterCode: 'Voer de code in', wrongCode: 'Verkeerde code',
    wind: 'Wind',
    'cond.clear-night': 'Helder', 'cond.cloudy': 'Bewolkt', 'cond.exceptional': 'Extreem weer',
    'cond.fog': 'Mist', 'cond.hail': 'Hagel', 'cond.lightning': 'Onweer',
    'cond.lightning-rainy': 'Onweer, regen', 'cond.partlycloudy': 'Half bewolkt',
    'cond.pouring': 'Stortregen', 'cond.rainy': 'Regen', 'cond.snowy': 'Sneeuw',
    'cond.snowy-rainy': 'Natte sneeuw', 'cond.sunny': 'Zonnig', 'cond.windy': 'Winderig',
    'cond.windy-variant': 'Winderig',
  },
  de: {
    unavailable: 'Nicht verfügbar', unknown: 'Unbekannt', missing: 'Fehlt',
    offline: 'Offline',
    on: 'An', off: 'Aus', turnOn: 'Einschalten', turnOff: 'Ausschalten',
    open: 'Offen', closed: 'Geschlossen', loading: 'Laden…', ok: 'OK',
    close: 'Schließen', increase: 'Erhöhen', decrease: 'Verringern',
    'state.on': 'An', 'state.off': 'Aus', 'state.open': 'Offen', 'state.closed': 'Geschlossen',
    'state.opening': 'Öffnet', 'state.closing': 'Schließt',
    'state.unavailable': 'Nicht verfügbar', 'state.unknown': 'Unbekannt',
    'state.home': 'Zuhause', 'state.not_home': 'Abwesend',
    'state.locked': 'Verriegelt', 'state.unlocked': 'Entriegelt', 'state.locking': 'Verriegeln',
    'state.unlocking': 'Entriegeln', 'state.jammed': 'Blockiert', 'state.idle': 'Inaktiv',
    'state.playing': 'Wiedergabe', 'state.paused': 'Pausiert', 'state.standby': 'Standby',
    'state.buffering': 'Puffern', 'state.cleaning': 'Reinigt', 'state.docked': 'Angedockt',
    'state.returning': 'Kehrt zurück', 'state.charging': 'Lädt',
    'state.above_horizon': 'Über dem Horizont', 'state.below_horizon': 'Unter dem Horizont',
    daysShort: ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'],
    daysLong: ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'],
    months: ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August',
      'September', 'Oktober', 'November', 'Dezember'],
    longDate: (day, date, month) => `${day}, ${date}. ${month}`,
    lightLow: 'Niedrig', lightMid: 'Mittel', lightFull: 'Voll',
    onPct: (pct) => `An · ${pct}%`,
    coverOpening: 'Öffnet', coverClosing: 'Schließt',
    coverPercentOpen: (pct) => `${pct}% offen`,
    coverOpen: 'Öffnen', coverStop: 'Stopp', coverClose: 'Schließen',
    coverPresetOpen: 'Offen', coverPresetHalf: 'Halb', coverPresetShut: 'Zu',
    'hvac.heat': 'Heizen', 'hvac.cool': 'Kühlen', 'hvac.heat_cool': 'Auto', 'hvac.auto': 'Auto',
    'hvac.dry': 'Trocknen', 'hvac.fan_only': 'Lüfter',
    'action.heating': 'Heizt', 'action.cooling': 'Kühlt', 'action.drying': 'Trocknet',
    'action.fan': 'Lüftet', 'action.idle': 'Leerlauf', 'action.off': 'Aus',
    'action.preheating': 'Vorheizen', 'action.defrosting': 'Abtauen',
    climateNow: (temp) => `Jetzt ${temp}°`,
    climateEco: 'Eco', climateDay: 'Tag', climateWarm: 'Warm',
    mediaNothing: 'Keine Wiedergabe', mediaPaused: 'Pausiert', mediaPlaying: 'Wiedergabe',
    mediaPausedLine: (sub) => `Pausiert · ${sub}`,
    mediaPrevious: 'Zurück', mediaPause: 'Pause', mediaPlay: 'Abspielen', mediaNext: 'Weiter',
    mediaStop: 'Stopp',
    detected: 'Erkannt', clear: 'Frei', wet: 'Nass', dry: 'Trocken', problem: 'Problem',
    allClear: 'Alles in Ordnung',
    calToday: 'Heute', calTomorrow: 'Morgen', calAllDay: 'Ganztägig',
    calUntil: (time) => `bis ${time}`, calNothing: 'Keine Termine',
    shortDate: (day, date, month) => `${day}, ${date}. ${month}`,
    tapAgain: 'Erneut tippen', run: 'Ausführen', cameraUnavailable: 'Kamera nicht verfügbar',
    'mode.home': 'Zuhause', 'mode.away': 'Abwesend', 'mode.night': 'Nacht',
    'mode.custom_bypass': 'Überbrücken', 'mode.vacation': 'Urlaub',
    armIn: (mode) => `${mode} aktivieren`,
    disarm: 'Deaktivieren', disarmed: 'Deaktiviert',
    armedHome: 'Aktiviert zuhause', armedAway: 'Aktiviert abwesend',
    armedNight: 'Aktiviert Nacht', armedVacation: 'Aktiviert Urlaub',
    armedBypass: 'Aktiviert (überbrückt)',
    arming: 'Aktiviere…', disarming: 'Deaktiviere…', pending: 'Ausstehend…',
    triggered: 'ALARM',
    changedBy: (who) => `von ${who}`,
    enterCode: 'Code eingeben', wrongCode: 'Falscher Code',
    wind: 'Wind',
    'cond.clear-night': 'Klar', 'cond.cloudy': 'Bewölkt', 'cond.exceptional': 'Unwetter',
    'cond.fog': 'Nebel', 'cond.hail': 'Hagel', 'cond.lightning': 'Gewitter',
    'cond.lightning-rainy': 'Gewitter, Regen', 'cond.partlycloudy': 'Teilweise bewölkt',
    'cond.pouring': 'Starkregen', 'cond.rainy': 'Regen', 'cond.snowy': 'Schnee',
    'cond.snowy-rainy': 'Schneeregen', 'cond.sunny': 'Sonnig', 'cond.windy': 'Windig',
    'cond.windy-variant': 'Windig',
  },
  cs: {
    unavailable: 'Nedostupné', unknown: 'Neznámé', missing: 'Chybí', offline: 'Offline',
    on: 'Zapnuto', off: 'Vypnuto', turnOn: 'Zapnout', turnOff: 'Vypnout',
    open: 'Otevřeno', closed: 'Zavřeno', loading: 'Načítání…', ok: 'OK',
    close: 'Zavřít', increase: 'Zvýšit', decrease: 'Snížit',
    'state.on': 'Zapnuto', 'state.off': 'Vypnuto', 'state.open': 'Otevřeno',
    'state.closed': 'Zavřeno', 'state.opening': 'Otevírá se', 'state.closing': 'Zavírá se',
    'state.unavailable': 'Nedostupné', 'state.unknown': 'Neznámé',
    'state.home': 'Doma', 'state.not_home': 'Pryč',
    'state.locked': 'Zamčeno', 'state.unlocked': 'Odemčeno', 'state.locking': 'Zamykání',
    'state.unlocking': 'Odemykání', 'state.jammed': 'Zaseknuto', 'state.idle': 'Nečinné',
    'state.playing': 'Přehrává se', 'state.paused': 'Pozastaveno',
    'state.standby': 'Pohotovost', 'state.buffering': 'Načítání', 'state.cleaning': 'Uklízí',
    'state.docked': 'V doku', 'state.returning': 'Vrací se', 'state.charging': 'Nabíjení',
    'state.above_horizon': 'Nad obzorem', 'state.below_horizon': 'Pod obzorem',
    daysShort: ['ne', 'po', 'út', 'st', 'čt', 'pá', 'so'],
    daysLong: ['neděle', 'pondělí', 'úterý', 'středa', 'čtvrtek', 'pátek', 'sobota'],
    // the genitive, as a date says it: 16. listopadu
    months: ['ledna', 'února', 'března', 'dubna', 'května', 'června', 'července', 'srpna',
      'září', 'října', 'listopadu', 'prosince'],
    longDate: (day, date, month) => `${day} ${date}. ${month}`,
    lightLow: 'Tlumené', lightMid: 'Střední', lightFull: 'Plné',
    onPct: (pct) => `Zapnuto · ${pct}%`,
    coverOpening: 'Otevírá se', coverClosing: 'Zavírá se',
    coverPercentOpen: (pct) => `${pct}% otevřeno`,
    coverOpen: 'Otevřít', coverStop: 'Zastavit', coverClose: 'Zavřít',
    coverPresetOpen: 'Otevřeno', coverPresetHalf: 'Napůl', coverPresetShut: 'Zavřeno',
    'hvac.heat': 'Topení', 'hvac.cool': 'Chlazení', 'hvac.heat_cool': 'Auto',
    'hvac.auto': 'Auto', 'hvac.dry': 'Odvlhčování', 'hvac.fan_only': 'Ventilátor',
    'action.heating': 'Topí', 'action.cooling': 'Chladí', 'action.drying': 'Odvlhčuje',
    'action.fan': 'Větrá', 'action.idle': 'Nečinné', 'action.off': 'Vypnuto',
    'action.preheating': 'Předehřívá', 'action.defrosting': 'Odmrazuje',
    climateNow: (temp) => `Nyní ${temp}°`,
    climateEco: 'Eco', climateDay: 'Den', climateWarm: 'Teplo',
    mediaNothing: 'Nic nehraje', mediaPaused: 'Pozastaveno', mediaPlaying: 'Přehrává se',
    mediaPausedLine: (sub) => `Pozastaveno · ${sub}`,
    mediaPrevious: 'Předchozí', mediaPause: 'Pozastavit', mediaPlay: 'Přehrát',
    mediaNext: 'Další', mediaStop: 'Zastavit',
    detected: 'Zjištěno', clear: 'Klid', wet: 'Mokro', dry: 'Sucho', problem: 'Problém',
    allClear: 'Vše v pořádku',
    calToday: 'Dnes', calTomorrow: 'Zítra', calAllDay: 'Celý den',
    calUntil: (time) => `do ${time}`, calNothing: 'Nic v plánu',
    // in numbers: cut to three letters, June and July are the same
    shortDate: (day, date, month, monthNumber) => `${day} ${date}. ${monthNumber}.`,
    tapAgain: 'Klepněte znovu', run: 'Spustit', cameraUnavailable: 'Kamera nedostupná',
    'mode.home': 'Doma', 'mode.away': 'Pryč', 'mode.night': 'Noc',
    'mode.custom_bypass': 'Obejití', 'mode.vacation': 'Dovolená',
    armIn: (mode) => `Zabezpečit: ${mode.toLowerCase()}`,
    disarm: 'Odbezpečit', disarmed: 'Odbezpečeno',
    armedHome: 'Zabezpečeno (doma)', armedAway: 'Zabezpečeno (pryč)',
    armedNight: 'Zabezpečeno (noc)', armedVacation: 'Zabezpečeno (dovolená)',
    armedBypass: 'Zabezpečeno (obejití)',
    arming: 'Zabezpečování…', disarming: 'Odbezpečování…', pending: 'Čeká se…',
    triggered: 'POPLACH',
    changedBy: (who) => `změna: ${who}`,
    enterCode: 'Zadejte kód', wrongCode: 'Nesprávný kód',
    wind: 'Vítr',
    'cond.clear-night': 'Jasno', 'cond.cloudy': 'Zataženo',
    'cond.exceptional': 'Extrémní počasí', 'cond.fog': 'Mlha', 'cond.hail': 'Kroupy',
    'cond.lightning': 'Bouřka', 'cond.lightning-rainy': 'Bouřka, déšť',
    'cond.partlycloudy': 'Polojasno', 'cond.pouring': 'Silný déšť', 'cond.rainy': 'Déšť',
    'cond.snowy': 'Sníh', 'cond.snowy-rainy': 'Déšť se sněhem', 'cond.sunny': 'Slunečno',
    'cond.windy': 'Větrno', 'cond.windy-variant': 'Větrno',
  },
};

/* `nl`, `nl-BE`, `de_AT`, `en-GB` -> the language; anything else -> en. */
function langOf(hass) {
  const raw = hass && ((hass.locale && hass.locale.language) || hass.language);
  const base = String(raw || '').trim().toLowerCase().split(/[-_]/)[0];
  return Object.prototype.hasOwnProperty.call(I18N, base) ? base : 'en';
}

/* A word in a language. A function entry takes the rest of the arguments
   (`tr(lang, 'coverPercentOpen', 40)`); a key missing from a language falls
   back to English rather than drawing nothing. */
function tr(lang, key, ...args) {
  const table = I18N[lang] || I18N.en;
  let v = table[key];
  if (v === undefined) v = I18N.en[key];
  if (v === undefined) return key;
  return typeof v === 'function' ? v(...args) : v;
}

/* One of HA's raw state ids as a word, or null when the table does not know
   it - the caller decides how to show an id nobody translated. */
function stateWord(lang, raw) {
  const v = (I18N[lang] || I18N.en)['state.' + raw];
  return v === undefined ? null : v;
}

/* Written only when it differs: for words built into the DOM once (the
   Offline badge, preset chips), so the render that runs on every frame of a
   drag leaves them alone unless the language actually changed. */
function setText(el, text) {
  if (el && el.textContent !== text) el.textContent = text;
}

/* Shared design tokens. One string, injected into every shadow root, so the
   browser parses it once per card rather than once per rule. */
const BASE_CSS = `
:host {
  --ns-ground: #0b0d10;
  --ns-surface: #16191f;
  --ns-surface-2: #1e232b;
  --ns-line: rgba(255,255,255,.09);
  --ns-text: #f2f4f7;
  --ns-muted: #98a1b0;
  --ns-accent: #ffb74a;
  --ns-accent-dim: rgba(255,183,74,.16);
  --ns-radius: 22px;
  --ns-danger: #f87171;
  display: block;
}
* { box-sizing: border-box; }
/* Every block below sets display, and a class rule outranks the UA sheet's
   [hidden] { display: none } - so without this, setting .hidden on a flex
   element does nothing at all. */
[hidden] { display: none !important; }
.card {
  position: relative;
  display: block;
  width: 100%;
  height: var(--ns-height, 200px);
  border-radius: var(--ns-radius);
  overflow: hidden;
  background: var(--ns-surface);
  color: var(--ns-text);
  font-family: Roboto, system-ui, -apple-system, "Segoe UI", sans-serif;
  -webkit-tap-highlight-color: transparent;
  user-select: none;
  -webkit-user-select: none;
  /* the browser keeps horizontal panning (swipe cards); we take the vertical */
  touch-action: pan-x;
  cursor: pointer;
}
.card.unavailable { opacity: .45; }

/* the fill is a solid block that slides - compositor only, never repainted */
.fillwrap {
  position: absolute;
  inset: 0;
  overflow: hidden;
  border-radius: inherit;
}
.fill {
  position: absolute;
  left: 0;
  right: 0;
  top: 0;
  height: 100%;
  /* A tint, not a floodlight. A solid accent block forces the text above and
     below the boundary into opposite contrast requirements and one of them
     always loses; a tint keeps light text readable across the whole card. */
  background: linear-gradient(180deg,
    var(--ns-fill-strong, rgba(255,183,74,.62)) 0%,
    var(--ns-fill-weak, rgba(255,183,74,.34)) 100%);
  opacity: var(--ns-fill-opacity, 1);
  transform: translate3d(0, calc((1 - var(--ns-fill, 0)) * 100%), 0);
  transition: transform .18s cubic-bezier(.22,.61,.36,1), opacity .18s linear;
  will-change: transform;
}
/* the level itself, unmistakable at arm's length */
.fill::after {
  content: '';
  position: absolute;
  left: 0; right: 0; top: 0;
  height: 3px;
  background: var(--ns-accent);
}
.fill.from-top::after { top: auto; bottom: 0; }
.card.dragging .fill { transition: none; }
.fill.from-top {
  transform: translate3d(0, calc(var(--ns-fill, 0) * -100%), 0);
}

.content {
  position: relative;
  height: 100%;
  padding: 18px 20px;
  text-shadow: 0 1px 3px rgba(0,0,0,.45);
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  pointer-events: none;
}
.row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}
.icon {
  width: 52px;
  height: 52px;
  border-radius: 16px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(255,255,255,.10);
  color: var(--ns-text);
  flex: none;
}
.card.on .icon { background: rgba(255,255,255,.16); }
.icon ha-icon { --mdc-icon-size: 30px; }
.value {
  font-size: 40px;
  font-weight: 700;
  line-height: 1;
  letter-spacing: -0.02em;
  font-variant-numeric: tabular-nums;
  padding-top: 4px;
}
.value small { font-size: 20px; font-weight: 600; opacity: .65; margin-left: 2px; }
.name {
  font-size: 22px;
  font-weight: 600;
  line-height: 28px;
  letter-spacing: -0.01em;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.sub {
  font-size: 15px;
  font-weight: 500;
  line-height: 20px;
  color: rgba(255,255,255,.72);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.presets {
  display: flex;
  gap: 8px;
  margin-top: 12px;
  pointer-events: auto;
}
.chip {
  flex: 1 1 0;
  min-width: 0;
  height: 56px;
  border: 0;
  border-radius: 14px;
  background: rgba(0,0,0,.28);
  color: #fff;
  font-family: inherit;
  font-size: 15px;
  font-weight: 600;
  letter-spacing: -0.01em;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
  touch-action: manipulation;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  padding: 0 6px;
  transition: transform .1s ease-out;
}
.chip:active { transform: scale(.94); }
.chip { background: rgba(0,0,0,.34); }
.card:not(.on) .chip { background: rgba(255,255,255,.10); }

.badge {
  position: absolute;
  top: 12px;
  right: 14px;
  font-size: 13px;
  font-weight: 700;
  letter-spacing: .08em;
  text-transform: uppercase;
  color: var(--ns-danger);
  pointer-events: none;
}
`;

/* ================================================================== *
 * Full-screen control sheet
 *
 * Lives on document.body, not inside the card, so no ancestor overflow or
 * transform can clip it. One instance is reused for every card on the panel.
 * ================================================================== */

const SHEET_CSS = `
:host {
  position: fixed;
  inset: 0;
  z-index: 10000;
  overflow: hidden;
  display: block;
  font-family: Roboto, system-ui, -apple-system, "Segoe UI", sans-serif;
  color: #f2f4f7;
  --ns-accent: #ffb74a;
  --ns-accent-strong: rgba(255,183,74,.62);
  --ns-glow: rgba(255,183,74,.22);
  --ns-halo: rgba(255,183,74,.18);
}
* { box-sizing: border-box; }
button {
  font: inherit;
  color: inherit;
  border: 0;
  padding: 0;
  background: none;
  cursor: pointer;
  touch-action: manipulation;
  -webkit-tap-highlight-color: transparent;
}
svg { display: block; fill: currentColor; }
/* An opaque page, not a dialog: nothing of the dashboard shows through. The
   accent glows in from the title's corner - one static gradient, painted once. */
.scrim {
  position: absolute;
  inset: 0;
  background: radial-gradient(140% 140% at 0% -20%, var(--ns-glow), rgba(11,13,16,0) 70%),
    #0b0d10;
  opacity: 0;
  transition: opacity .16s linear;
}
.scrim.in { opacity: 1; }
.wrap {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  padding: 10px 12px 18px 20px;
  gap: 14px;
  opacity: 0;
  transform: translate3d(0, 12px, 0);
  transition: opacity .18s linear, transform .18s cubic-bezier(.22,.61,.36,1);
}
.wrap.in { opacity: 1; transform: none; }

/* the whole strip closes, not just the button at its end */
.head {
  display: flex;
  align-items: center;
  gap: 12px;
  flex: none;
  min-height: 80px;
  cursor: pointer;
}
.hl { flex: 1; min-width: 0; }
.title, .state { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.title { font-size: 24px; font-weight: 700; letter-spacing: -0.01em; }
.state { margin-top: 2px; font-size: 15px; font-weight: 600; color: var(--ns-accent); }
.x {
  width: 80px; height: 80px; flex: none;
  border-radius: 50%;
  background: rgba(242,244,247,.14);
  display: flex; align-items: center; justify-content: center;
  transition: transform .1s ease-out;
}
.x svg { width: 42px; height: 42px; }
.x:active, .step:active, .act:active, .big:active .ring { transform: scale(.95); }

.body { flex: 1; display: flex; gap: 16px; min-height: 0; }
.track {
  position: relative;
  flex: none;
  width: clamp(120px, 31%, 200px);
  border-radius: 44px;
  overflow: hidden;
  background: rgba(242,244,247,.07);
  touch-action: none;
  cursor: pointer;
}
.tfill {
  position: absolute;
  left: 0; right: 0; top: 0;
  height: 100%;
  background: linear-gradient(to bottom, var(--ns-accent), var(--ns-accent-strong));
  transform: translate3d(0, calc((1 - var(--ns-fill, 0)) * 100%), 0);
  transition: transform .16s cubic-bezier(.22,.61,.36,1);
}
.track.dragging .tfill { transition: none; }
.tfill.from-top {
  transform: translate3d(0, calc(var(--ns-fill, 0) * -100%), 0);
  background: linear-gradient(to bottom, var(--ns-accent-strong), var(--ns-accent));
}
.grip {
  position: absolute;
  left: 50%; top: 14px;
  width: 44px; height: 6px; margin-left: -22px;
  border-radius: 3px;
  background: rgba(11,13,16,.35);
}
.tfill.from-top .grip { top: auto; bottom: 14px; }

.side { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 10px; }
.tval {
  flex: none;
  height: 76px;
  display: flex;
  align-items: center;
  font-size: 68px;
  line-height: 1;
  font-weight: 700;
  letter-spacing: -0.02em;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  overflow: hidden;
}
.steps {
  flex: none;
  height: 72px;
  display: flex;
  align-items: center;
  border-radius: 36px;
  background: #1e232b;
}
.step {
  flex: 1;
  height: 100%;
  display: flex; align-items: center; justify-content: center;
  transition: transform .1s ease-out;
}
.step svg { width: 36px; height: 36px; }
.steps i { flex: none; width: 2px; height: 32px; background: rgba(242,244,247,.12); }

/* up to three actions as full-width rows, four as a 2x2 of tiles */
.actions {
  flex: 1;
  min-height: 0;
  /* on a tall Pro 120 they would grow into slabs */
  max-height: 300px;
  display: grid;
  gap: 10px;
  grid-template-rows: repeat(3, minmax(0, 1fr));
}
.actions.n4 { grid-template-columns: 1fr 1fr; grid-template-rows: repeat(2, minmax(0, 1fr)); }
.act {
  min-width: 0;
  border-radius: 24px;
  background: #1e232b;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 0 18px;
  font-size: 17px;
  font-weight: 700;
  text-align: left;
  overflow: hidden;
  transition: transform .1s ease-out;
}
.act span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.act ha-icon { --mdc-icon-size: 26px; flex: none; }
.actions.n4 .act, .actions.tiles .act {
  flex-direction: column;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0;
  padding: 12px 10px 10px 14px;
  font-size: 15px;
}
.actions.n4 .act ha-icon, .actions.tiles .act ha-icon { --mdc-icon-size: 28px; }
.act.primary { background: var(--ns-accent); color: #0b0d10; }

/* without a level: one big round button */
.toggle { flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 12px; }
.bigwrap { flex: 1; min-height: 0; display: flex; align-items: center; justify-content: center; }
.big {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 14px;
  font-size: 20px;
  font-weight: 700;
}
.ring {
  width: min(220px, 46vmin);
  height: min(220px, 46vmin);
  border-radius: 50%;
  padding: 7%;
  background: var(--ns-halo);
  transition: transform .1s ease-out;
}
.core {
  width: 100%; height: 100%;
  border-radius: 50%;
  background: var(--ns-accent);
  color: #0b0d10;
  display: flex; align-items: center; justify-content: center;
}
.core ha-icon { --mdc-icon-size: 80px; }
.big.off .ring { background: #16191f; }
.big.off .core { background: #1e232b; color: #98a1b0; }
.bigstate { font-size: 44px; font-weight: 700; text-align: center; }
.toggle .actions {
  flex: none;
  height: 80px;
  grid-template-rows: minmax(0, 1fr);
  grid-auto-flow: column;
  grid-auto-columns: minmax(0, 1fr);
}
`;

const SVG_CLOSE = '<svg viewBox="0 0 24 24"><path d="M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg>';
const SVG_ADD = '<svg viewBox="0 0 24 24"><path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z"/></svg>';
const SVG_REMOVE = '<svg viewBox="0 0 24 24"><path d="M19 13H5v-2h14v2z"/></svg>';

/* Untouched this long, the sheet closes itself. The app's panel setting
   `popup_timeout` is the same idea; 30 s is its default. */
const SHEET_TIMEOUT_MS = 30000;

/* `color` with an alpha, for a hex or an rgb() colour; null for anything else
   (a CSS name), where the caller keeps its fallback. */
function rgbaOf(color, alpha) {
  const c = String(color || '').trim();
  let m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c);
  if (m) {
    const h = m[1].length === 3 ? m[1].split('').map((x) => x + x).join('') : m[1];
    const n = parseInt(h, 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
  }
  m = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(c);
  return m ? `rgba(${m[1]},${m[2]},${m[3]},${alpha})` : null;
}

class NsSheet extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this.shadowRoot.innerHTML = `
      <style>${SHEET_CSS}</style>
      <div class="scrim"></div>
      <div class="wrap">
        <div class="head" role="button">
          <div class="hl">
            <div class="title"></div>
            <div class="state"></div>
          </div>
          <button class="x" aria-label="Close">${SVG_CLOSE}</button>
        </div>
        <div class="body">
          <div class="track"><div class="tfill"><div class="grip"></div></div></div>
          <div class="side">
            <div class="tval"></div>
            <div class="steps">
              <button class="step down" aria-label="Decrease">${SVG_REMOVE}</button>
              <i></i>
              <button class="step up" aria-label="Increase">${SVG_ADD}</button>
            </div>
          </div>
        </div>
        <div class="toggle">
          <div class="bigwrap">
            <button class="big"><span class="ring"><span class="core"><ha-icon></ha-icon></span></span><span class="blabel"></span></button>
            <div class="bigstate"></div>
          </div>
        </div>
      </div>
    `;
    const $ = (q) => this.shadowRoot.querySelector(q);
    this._scrim = $('.scrim');
    this._wrap = $('.wrap');
    this._head = $('.head');
    this._title = $('.title');
    this._state = $('.state');
    this._body = $('.body');
    this._side = $('.side');
    this._track = $('.track');
    this._tfill = $('.tfill');
    this._tval = $('.tval');
    this._toggle = $('.toggle');
    this._big = $('.big');
    this._bigIcon = $('.core ha-icon');
    this._bigLabel = $('.blabel');
    this._bigState = $('.bigstate');
    this._actions = document.createElement('div');
    this._actions.className = 'actions';
    this._side.append(this._actions);
    this._trackActive = false;
    this._held = 0;

    // Opened from a tap, the sheet is on screen before that tap's click is
    // delivered, and the click would land on whatever is now under the finger.
    this.addEventListener('click', (e) => {
      if (performance.now() - this._openedAt < 350) {
        e.stopPropagation();
        e.preventDefault();
      }
    }, true);
    // every touch starts the auto-close count again; a finger held down (on
    // the slider, mid-drag) stops it until it lifts
    this.addEventListener('pointerdown', () => {
      this._held++;
      clearTimeout(this._autoTimer);
    }, true);
    const lifted = () => {
      this._held = Math.max(0, this._held - 1);
      this._armAuto();
    };
    this.addEventListener('pointerup', lifted, true);
    this.addEventListener('pointercancel', lifted, true);

    this._head.addEventListener('click', () => this.close());
    this._scrim.addEventListener('click', () => this.close());
    $('.up').addEventListener('click', () => this._step(+this._opts.step));
    $('.down').addEventListener('click', () => this._step(-this._opts.step));
    this._big.addEventListener('click', () => this._run(this._bigAction));

    this._bindTrack();
  }

  /* opts: {title, state, value 0..1, fromTop, step, accent, showLevel, enabled,
            active (no level: whether it is on), onInput(v), onCommit(v),
            actions:[{label, icon, primary, enabled, close, run}] } */
  open(opts) {
    clearTimeout(this._closeTimer);
    if (this._opts && this._opts.onClose) this._opts.onClose();
    this._trackActive = false;
    this._held = 0;
    this._openedAt = performance.now();
    this.update(opts);

    const host = (window.NsPanelCards && window.NsPanelCards.sheetHost) || document.body;
    if (this.parentNode !== host) {
      this.style.position = host === document.body ? 'fixed' : 'absolute';
      host.appendChild(this);
    }
    this._armAuto();
    // one frame so the transition has a starting point to run from
    requestAnimationFrame(() => {
      this._scrim.classList.add('in');
      this._wrap.classList.add('in');
    });
  }

  update(opts) {
    this._opts = Object.assign({ step: 5, fromTop: false, accent: '#ffb74a',
      showLevel: true, enabled: true }, opts);
    const o = this._opts;
    const accent = cssColor(o.accent);
    this.style.setProperty('--ns-accent', accent);
    this.style.setProperty('--ns-accent-strong', rgbaOf(accent, .62) || accent);
    this.style.setProperty('--ns-glow', rgbaOf(accent, .22) || 'rgba(0,0,0,0)');
    this.style.setProperty('--ns-halo', rgbaOf(accent, .18) || '#16191f');
    // a singleton shared by every card, so the card opening it says the language
    const lang = o.lang;
    this.shadowRoot.querySelector('.x').setAttribute('aria-label', tr(lang, 'close'));
    this.shadowRoot.querySelector('.up').setAttribute('aria-label', tr(lang, 'increase'));
    this.shadowRoot.querySelector('.down').setAttribute('aria-label', tr(lang, 'decrease'));
    this._title.textContent = o.title || '';
    this._state.textContent = o.state || '';
    this._body.style.display = o.showLevel ? '' : 'none';
    this._toggle.style.display = o.showLevel ? 'none' : '';
    this._body.style.opacity = o.enabled ? '' : '.45';
    this._tfill.classList.toggle('from-top', !!o.fromTop);
    if (!o.enabled || !o.showLevel) {
      this._trackActive = false;
      this._track.classList.remove('dragging');
    }
    this._body.querySelectorAll('.step').forEach((b) => { b.disabled = !o.enabled; });
    if (!this._trackActive) this.setValue(o.value);

    const all = (o.actions || []).slice(0, 4);
    // without a level the primary action is the big button; the rest are tiles
    const big = o.showLevel ? null : all.find((a) => a.primary) || null;
    const list = all.filter((a) => a !== big);
    this._bigAction = big;
    if (!o.showLevel) {
      this._big.style.display = big ? '' : 'none';
      this._bigState.style.display = big ? 'none' : '';
      this._bigState.textContent = o.state || '';
      if (big) {
        this._big.classList.toggle('off', o.active === false);
        this._big.disabled = !o.enabled || big.enabled === false;
        this._big.style.opacity = this._big.disabled ? '.4' : '';
        this._bigIcon.setAttribute('icon', big.icon || 'mdi:power');
        this._bigLabel.textContent = big.label;
      }
    }
    // the one actions element moves to where this mode draws it
    const home = o.showLevel ? this._side : this._toggle;
    if (this._actions.parentNode !== home) home.append(this._actions);
    this._actions.className = 'actions' + (list.length === 4 ? ' n4' : '') +
      (o.showLevel ? '' : ' tiles');
    while (this._actions.children.length > list.length) this._actions.lastChild.remove();
    list.forEach((a, i) => {
      let b = this._actions.children[i];
      if (!b) {
        b = document.createElement('button');
        b.append(document.createElement('ha-icon'), document.createElement('span'));
        b.addEventListener('click', () => this._run(b._action));
        this._actions.appendChild(b);
      }
      b._action = a;
      b.className = 'act' + (a.primary ? ' primary' : '');
      b.disabled = !o.enabled || a.enabled === false;
      b.style.opacity = b.disabled ? '.35' : '';
      b.firstChild.setAttribute('icon', a.icon || '');
      b.firstChild.style.display = a.icon ? '' : 'none';
      b.lastChild.textContent = a.label;
    });
    this._actions.style.display = list.length ? '' : 'none';
  }

  _run(a) {
    if (!a || !this._opts.enabled || a.enabled === false) return;
    haptic(this, 'light');
    a.run();
    if (a.close !== false) this.close();
  }

  setValue(v) {
    this._value = clamp(v, 0, 1);
    this.style.setProperty('--ns-fill', String(this._value));
    const format = this._opts && this._opts.format;
    this._tval.textContent = format ? format(this._value) : Math.round(this._value * 100) + '%';
  }

  close() {
    clearTimeout(this._closeTimer);
    clearTimeout(this._autoTimer);
    this._trackActive = false;
    if (this._opts && this._opts.onClose) this._opts.onClose();
    this._scrim.classList.remove('in');
    this._wrap.classList.remove('in');
    const done = () => { if (this.parentNode) this.parentNode.removeChild(this); };
    this._closeTimer = setTimeout(done, 200);
  }

  _armAuto() {
    clearTimeout(this._autoTimer);
    if (this._held > 0 || !this.parentNode) return;
    this._autoTimer = setTimeout(() => this.close(), SHEET_TIMEOUT_MS);
  }

  _step(delta) {
    if (!this._opts.enabled || !this._opts.showLevel) return;
    haptic(this, 'light');
    const v = clamp(this._value + delta / 100, 0, 1);
    this.setValue(v);
    if (this._opts.onInput) this._opts.onInput(v);
    if (this._opts.onCommit) this._opts.onCommit(v);
  }

  _bindTrack() {
    const t = this._track;

    // the sheet's track is absolute: touch position IS the value. It is a
    // dedicated full-height surface, so there is nothing to be precise about.
    // fromTop only changes where the fill is anchored, never the mapping: the
    // top of the track is always "more", so your finger sits on the boundary.
    const valueAt = (clientY) => {
      const r = t.getBoundingClientRect();
      return clamp(1 - (clientY - r.top) / r.height, 0, 1);
    };

    t.addEventListener('pointerdown', (e) => {
      if (!this._opts.enabled || !this._opts.showLevel) return;
      this._trackActive = true;
      t.setPointerCapture(e.pointerId);
      t.classList.add('dragging');
      const v = valueAt(e.clientY);
      this.setValue(v);
      if (this._opts.onInput) this._opts.onInput(v);
      haptic(this, 'selection');
    });
    t.addEventListener('pointermove', (e) => {
      if (!this._trackActive) return;
      const v = valueAt(e.clientY);
      this.setValue(v);
      if (this._opts.onInput) this._opts.onInput(v);
    });
    const end = () => {
      if (!this._trackActive) return;
      this._trackActive = false;
      t.classList.remove('dragging');
      if (this._opts.onCommit) this._opts.onCommit(this._value);
    };
    t.addEventListener('pointerup', end);
    t.addEventListener('pointercancel', () => {
      this._trackActive = false;
      t.classList.remove('dragging');
    });
  }
}
customElements.define('ns-sheet', NsSheet);

let _sheet = null;
function sheet() {
  if (!_sheet) _sheet = document.createElement('ns-sheet');
  return _sheet;
}

/* HA omits current brightness while a light is off. Supported modes are
   the capability contract; a running on/off effect may restrict it further. */
function lightCapabilities(s) {
  const attrs = s && s.attributes || {};
  const modes = Array.isArray(attrs.supported_color_modes) ? attrs.supported_color_modes : [];
  const brightness = !(isOn(s) && attrs.color_mode === 'onoff') &&
    !modes.includes('onoff') &&
    modes.some((m) => ['brightness', 'color_temp', 'hs', 'xy', 'rgb', 'rgbw', 'rgbww', 'white'].includes(m));
  const color = brightness && modes.some((m) => ['hs', 'xy', 'rgb', 'rgbw', 'rgbww'].includes(m));
  return { available: !isBroken(s), brightness, color,
    temperature: brightness && (modes.includes('color_temp') || color) };
}

function lightPresetAllowed(s, p) {
  const c = lightCapabilities(s);
  if (!c.available) return false;
  if (p.scene != null || p.brightness_pct === 0) return true;
  if (p.brightness_pct !== undefined && !c.brightness) return false;
  if (p.rgb_color !== undefined && !c.color) return false;
  if (p.color_temp_kelvin !== undefined && !c.temperature) return false;
  if (p.effect !== undefined) {
    const a = s.attributes || {};
    if (!(a.supported_features & 4) || !Array.isArray(a.effect_list) || !a.effect_list.includes(p.effect)) return false;
  }
  return true;
}

/* ================================================================== *
 * Base card - gestures, hass diffing, render scheduling
 * ================================================================== */

class NsBaseCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this._built = false;
    this._local = null;          // value being dragged / just committed
    this._localUntil = 0;        // ignore incoming hass echoes until this time
    this._lastSent = 0;
    this._raf = null;
  }

  /* ---- config ---- */

  setConfig(config) {
    if (!config || !config.entity) {
      throw new Error(`${this.constructor.cardType}: an "entity" is required`);
    }
    const domain = config.entity.split('.')[0];
    if (domain !== this.constructor.domain) {
      throw new Error(
        `${this.constructor.cardType}: "${config.entity}" is a ${domain} entity, ` +
        `this card takes ${this.constructor.domain}.*`
      );
    }
    this._onCancel();
    this._explicitPresets = Array.isArray(config.presets);
    this._config = Object.assign({
      title: null,
      name: null,            // the original spelling of title; still honoured
      icon: null,
      height: 200,
      accent: null,
      step: 5,
      long_press_ms: 500,
      drag_travel: 0,          // px of travel for the full range; 0 = card height
      live: false,             // send updates mid-drag (off = quieter, snappier)
      echo_ms: 1500,
      haptics: true,
      swipe_safe: true,        // release horizontal drags back to the page
      show_presets: true,
      long_press: 'sheet',
    }, this.constructor.defaultOptions, config);
    // Presets have to be settled here, not in a subclass after super() returns:
    // _build() below reads them, so a config without a `presets` key - which is
    // what getStubConfig and the GUI editor both hand over - used to throw.
    if (!Array.isArray(this._config.presets)) {
      this._config.presets = this.constructor.defaultPresets;
    }
    this._built = false;
    if (this.shadowRoot) this._build();
    if (this._hass) this._sync(true);
  }

  set hass(hass) {
    const prev = this._hass;
    this._hass = hass;
    // The user's language, resolved once per hass rather than once per word.
    const lang = langOf(hass);
    const relang = lang !== this._lang;
    this._lang = lang;
    if (!this._config) return;
    // Diff down to the one entity we care about. HA pushes a new hass object on
    // every state change in the house; on this hardware that is the difference
    // between a smooth panel and a stuttering one. A language change is the
    // one thing besides the entity that changes what the card says.
    const id = this._config.entity;
    if (prev && !relang && prev.states[id] === hass.states[id]) return;
    this._sync(false);
  }

  get hass() { return this._hass; }

  /* A word in the Home Assistant user's language. */
  _t(key, ...args) { return tr(this._lang, key, ...args); }

  /* A preset's label: its own name when it has one; a default preset carries
     an `i18n` key instead, so "Low" reads "Laag" on a Dutch panel. */
  _presetLabel(p, fallback) {
    return p.i18n ? this._t(p.i18n) : (p.name || fallback);
  }

  /* The chips are built once in _build(); a language change relabels them. */
  _labelChips(fallback) {
    if (!this._elPresets) return;
    const list = this._config.presets;
    Array.from(this._elPresets.children).forEach((b, i) => {
      if (list[i]) setText(b, this._presetLabel(list[i], fallback(list[i])));
    });
  }

  /* HA asks the class for its GUI editor; each card registers one under its
     own tag. See the editor section near the bottom of this file. */
  static getConfigElement() { return document.createElement(this.cardType + '-editor'); }

  /* Overridden per card; the base has none so the subclass list is the only
     place a card's own defaults live. Same rule as defaultPresets: a card
     cannot set these after super.setConfig(), because _build() has run. */
  static get defaultPresets() { return []; }
  static get defaultOptions() { return {}; }

  getCardSize() { return Math.max(2, Math.round(this._config.height / 50)); }
  getLayoutOptions() { return { grid_rows: this.getCardSize(), grid_columns: 6 }; }

  connectedCallback() { this._build(); if (this._hass) this._sync(true); }
  disconnectedCallback() { this._cancelPress(); }

  /* ---- state helpers ---- */

  get _stateObj() {
    return this._hass && this._config ? this._hass.states[this._config.entity] : null;
  }

  _accent() {
    return cssColor(this._config.accent || this.constructor.accent);
  }

  /* What the card calls the thing. `title` wins, `name` is the older spelling
     of the same option, and the entity's friendly_name is the fallback - which
     is why a card with no title says "Dining table" and not "dining lights". */
  _title() {
    const s = this._stateObj;
    return this._config.title || this._config.name || friendly(s, this._config.entity);
  }

  /* Value currently on screen: the local drag value wins while it is fresh,
     so a slow HA round-trip can never yank the fill back under your finger. */
  _displayValue() {
    if (this._local !== null && Date.now() < this._localUntil) return this._local;
    if (this._local !== null && this._dragging) return this._local;
    this._local = null;
    return this._entityValue();
  }

  /* ---- rendering ---- */

  _scheduleRender() {
    if (this._raf !== null) return;
    this._raf = requestAnimationFrame(() => {
      this._raf = null;
      this._render();
    });
  }

  _sync() { this._scheduleRender(); }

  /* ---- service calls ---- */

  _call(domain, service, data) {
    if (!this._hass) return;
    this._hass.callService(domain, service, Object.assign({
      entity_id: this._config.entity,
    }, data || {}));
  }

  _haptic(kind) {
    if (this._config.haptics) haptic(this, kind);
  }

  /* ---- gesture engine ---- */

  _bindGestures(surface) {
    this._surface = surface;
    surface.addEventListener('pointerdown', (e) => this._onDown(e));
    surface.addEventListener('pointermove', (e) => this._onMove(e));
    surface.addEventListener('pointerup', (e) => this._onUp(e));
    surface.addEventListener('pointercancel', () => this._onCancel());
    // A long-press on Android otherwise pops the text-selection / context menu
    surface.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  _onDown(e) {
    if (e.button !== undefined && e.button !== 0) return;
    if (isBroken(this._stateObj)) return;
    this._p = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      t: Date.now(),
      axis: null,
      startValue: this._displayValue(),
    };
    this._dragging = false;
    this._pressTimer = setTimeout(() => {
        this._pressTimer = null;
        if (!this._p || this._p.axis) return;
        this._p.consumed = true;
        if (this._longPressActs()) this._haptic('medium');
        this._longPress();
      }, this._config.long_press_ms);
  }

  _shortPress() { this._onTap(); }
  _longPress() { if (this._config.long_press !== 'none') this._openSheet(); }
  _longPressActs() { return this._config.long_press !== 'none'; }
  _canDrag() { return true; }

  _onMove(e) {
    const p = this._p;
    if (!p || e.pointerId !== p.id || p.consumed) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;

    if (!p.axis) {
      const adx = Math.abs(dx);
      const ady = Math.abs(dy);
      if (adx < 8 && ady < 8) return;
      // Axis lock. A horizontal-first gesture is somebody swiping between pages
      // in a swipe card, so we let go of it entirely rather than fighting for it.
      if (this._config.swipe_safe && adx >= ady) {
        p.axis = 'x';
        this._cancelPress();
        return;
      }
      if (!this._canDrag()) {
        p.consumed = true;
        this._cancelPress();
        return;
      }
      p.axis = 'y';
      this._cancelPress();
      this._dragging = true;
      this._card.classList.add('dragging');
      try { this._surface.setPointerCapture(p.id); } catch (err) { /* ignore */ }
      this._haptic('selection');
    }
    if (p.axis !== 'y') return;

    const travel = this._config.drag_travel || this._card.clientHeight || 200;
    const next = clamp(p.startValue - dy / travel, 0, 1);
    this._local = next;
    this._scheduleRender();

    if (this._config.live && Date.now() - this._lastSent > 400) {
      this._lastSent = Date.now();
      this._commit(next, true);
    }
  }

  _onUp(e) {
    const p = this._p;
    this._cancelPress();
    if (!p || (e && e.pointerId !== p.id)) { this._reset(); return; }

    if (p.consumed) { this._reset(); return; }

    if (p.axis === 'y') {
      this._localUntil = Date.now() + this._config.echo_ms;
      this._commit(this._local, false);
      this._haptic('light');
    } else if (!p.axis && Date.now() - p.t < this._config.long_press_ms) {
      this._haptic('light');
      this._shortPress();
    }
    this._reset();
  }

  _onCancel() { this._cancelPress(); this._reset(); }

  _cancelPress() {
    if (this._pressTimer) { clearTimeout(this._pressTimer); this._pressTimer = null; }
  }

  _reset() {
    if (this._p && this._surface) {
      try { this._surface.releasePointerCapture(this._p.id); } catch (err) { /* ignore */ }
    }
    this._p = null;
    this._dragging = false;
    if (this._card) this._card.classList.remove('dragging');
    this._scheduleRender();
  }

  /* subclasses implement: _entityValue, _commit, _onTap, _openSheet, _render, _build */
}

/* ================================================================== *
 * Light
 * ================================================================== */

class NsPanelLightCard extends NsBaseCard {
  static get cardType() { return 'nspanel-light-card'; }
  static get domain() { return 'light'; }
  static get accent() { return '#ffb74a'; }
  static get defaultOptions() { return { follow_color: true }; }

  static getStubConfig(hass) {
    const found = hass && hass.states
      ? Object.keys(hass.states).find((e) => e.indexOf('light.') === 0)
      : null;
    return { entity: found || 'light.example', height: 200 };
  }

  static get defaultPresets() {
    return [
      { name: 'Low', i18n: 'lightLow', brightness_pct: 15 },
      { name: 'Mid', i18n: 'lightMid', brightness_pct: 50 },
      { name: 'Full', i18n: 'lightFull', brightness_pct: 100 },
    ];
  }

  _canDrag() { return lightCapabilities(this._stateObj).brightness; }

  _presets() {
    return this._explicitPresets || this._canDrag() ? this._config.presets : [];
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    if (this._sheetOpen) sheet().close();
  }

  _entityValue() {
    const s = this._stateObj;
    if (!s || s.state !== 'on') return 0;
    const b = s.attributes.brightness;
    return typeof b === 'number' ? clamp(b / 255, 0, 1) : 1;
  }

  /* The colour to paint the card in: the bulb's own when it has one and is on,
     otherwise the configured accent. An explicit `accent:` always wins - if
     someone picked a colour, the card is not going to argue.
     HA reports rgb_color for colour-temperature lights too, computed from the
     kelvin, so a warm white lamp tints the card warm without any special case
     here. A brightness-only or on/off light reports none, and keeps the amber. */
  _tint() {
    const cfg = this._config;
    if (cfg.accent || cfg.follow_color === false) return null;
    const s = this._stateObj;
    if (!s || s.state !== 'on') return null;
    const rgb = s.attributes.rgb_color;
    if (!Array.isArray(rgb) || rgb.length < 3) return null;
    if (rgb.some((c) => typeof c !== 'number')) return null;
    return readableTint(rgb);
  }

  /* What the sheet and the fill should use right now. */
  _liveAccent() {
    const t = this._tint();
    return t ? `rgb(${t[0]},${t[1]},${t[2]})` : this._accent();
  }

  /* Push the colour into the custom properties, but only when it has actually
     changed - this runs on every frame of a drag. */
  _paintTint() {
    const t = this._tint();
    const stamp = t ? t.join(',') : '';
    if (stamp === this._tintShown) return;
    this._tintShown = stamp;
    const stops = t
      ? { strong: `rgba(${t[0]},${t[1]},${t[2]},.62)`, weak: `rgba(${t[0]},${t[1]},${t[2]},.34)` }
      : tintStops(this._accent());
    this._card.style.setProperty('--ns-accent', t ? `rgb(${t[0]},${t[1]},${t[2]})` : this._accent());
    this._card.style.setProperty('--ns-fill-strong', stops.strong);
    this._card.style.setProperty('--ns-fill-weak', stops.weak);
  }

  _build() {
    if (this._built || !this._config) return;
    this._built = true;
    const cfg = this._config;

    this.shadowRoot.innerHTML = `
      <style>${BASE_CSS}</style>
      <div class="card" style="--ns-height:${cfg.height}px;--ns-accent:${this._accent()};
        --ns-fill-strong:${tintStops(this._accent()).strong};
        --ns-fill-weak:${tintStops(this._accent()).weak}">
        <div class="fillwrap"><div class="fill"></div></div>
        <div class="badge" hidden>Offline</div>
        <div class="content">
          <div class="row">
            <div class="icon"><ha-icon></ha-icon></div>
            <div class="value">0<small>%</small></div>
          </div>
          <div>
            <div class="name"></div>
            <div class="sub"></div>
            <div class="presets" hidden></div>
          </div>
        </div>
      </div>
    `;

    this._card = this.shadowRoot.querySelector('.card');
    this._elIcon = this.shadowRoot.querySelector('.icon ha-icon');
    this._elValue = this.shadowRoot.querySelector('.value');
    this._elName = this.shadowRoot.querySelector('.name');
    this._elSub = this.shadowRoot.querySelector('.sub');
    this._elBadge = this.shadowRoot.querySelector('.badge');
    this._elPresets = this.shadowRoot.querySelector('.presets');

    if (cfg.show_presets && cfg.presets.length) {
      this._elPresets.hidden = false;
      cfg.presets.slice(0, 4).forEach((p) => {
        const b = document.createElement('button');
        b.className = 'chip';
        b.type = 'button';
        b.textContent = this._presetLabel(p, `${p.brightness_pct}%`);
        b.addEventListener('click', (e) => {
          e.stopPropagation();
          this._haptic('light');
          this._applyPreset(p);
        });
        // keep chip touches out of the card's drag engine entirely
        b.addEventListener('pointerdown', (e) => e.stopPropagation());
        this._elPresets.appendChild(b);
      });
    }

    this._bindGestures(this._card);
  }

  _applyPreset(p) {
    if (!lightPresetAllowed(this._stateObj, p)) return;
    const data = {};
    if (p.brightness_pct !== undefined) data.brightness_pct = p.brightness_pct;
    if (p.color_temp_kelvin !== undefined) data.color_temp_kelvin = p.color_temp_kelvin;
    if (p.rgb_color !== undefined) data.rgb_color = p.rgb_color;
    if (p.effect !== undefined) data.effect = p.effect;
    if (p.scene) {
      this._hass.callService('scene', 'turn_on', { entity_id: p.scene });
      return;
    }
    if (p.brightness_pct === 0) { this._call('light', 'turn_off'); return; }
    this._local = (data.brightness_pct || 100) / 100;
    this._localUntil = Date.now() + this._config.echo_ms;
    this._scheduleRender();
    this._call('light', 'turn_on', data);
  }

  _shortPress() {
    if (this._config.swap_press_actions === true) {
      if (this._config.long_press !== 'none') this._openSheet();
    } else this._onTap();
  }

  _longPress() {
    if (this._config.swap_press_actions === true) this._onTap();
    else super._longPress();
  }

  _longPressActs() { return this._config.swap_press_actions === true || super._longPressActs(); }

  _onTap() { if (!isBroken(this._stateObj)) this._call('light', 'toggle'); }

  _commit(v) {
    if (isBroken(this._stateObj) || !this._canDrag()) return;
    const pct = Math.round(v * 100);
    if (pct <= 0) this._call('light', 'turn_off');
    else this._call('light', 'turn_on', { brightness_pct: pct });
  }

  _openSheet() {
    if (isBroken(this._stateObj)) return;
    sheet().open(this._sheetOptions());
    this._sheetOpen = true;
  }

  _sheetOptions() {
    const s = this._stateObj;
    const acts = this._presets().slice(0, 3).map((p) => ({
      label: this._presetLabel(p, `${p.brightness_pct}%`),
      icon: p.icon || 'mdi:lightbulb-on-outline',
      enabled: lightPresetAllowed(s, p),
      run: () => this._applyPreset(p),
    }));
    acts.push({
      label: this._t(isOn(s) ? 'turnOff' : 'turnOn'),
      icon: isOn(s) ? 'mdi:lightbulb-off' : 'mdi:lightbulb-on',
      primary: true,
      run: () => {
        if (!isBroken(this._stateObj)) this._call('light', isOn(s) ? 'turn_off' : 'turn_on');
      },
    });
    return {
      title: this._title(),
      state: this._t(isBroken(s) ? 'unavailable' : (isOn(s) ? 'on' : 'off')),
      lang: this._lang,
      showLevel: this._canDrag(),
      active: isOn(s),
      enabled: !isBroken(s),
      onClose: () => { this._sheetOpen = false; },
      value: this._displayValue(),
      accent: this._liveAccent(),
      step: this._config.step,
      actions: acts,
      onInput: (v) => {
        this._local = v;
        this._localUntil = Date.now() + this._config.echo_ms;
        this._scheduleRender();
      },
      onCommit: (v) => this._commit(v),
    };
  }

  _render() {
    if (!this._card) return;
    const cfg = this._config;
    const s = this._stateObj;
    const broken = isBroken(s);
    const on = isOn(s);
    const dimmable = this._canDrag();
    if (!dimmable || broken) { this._local = null; this._localUntil = 0; }
    const v = dimmable ? this._displayValue() : (on ? 1 : 0);
    const pct = Math.round(v * 100);

    this._card.classList.toggle('unavailable', broken);
    this._card.classList.toggle('on', on && !broken);
    this._elBadge.hidden = !broken;

    this._card.style.setProperty('--ns-fill', String(on && !broken ? v : 0));
    this._card.style.setProperty('--ns-fill-opacity', on && !broken ? '1' : '0');
    this._paintTint();

    this._elIcon.setAttribute('icon',
      cfg.icon || (s && s.attributes.icon) || (on ? 'mdi:lightbulb-on' : 'mdi:lightbulb-outline'));
    this._elName.textContent = this._title();

    this._elValue.style.display = dimmable && on ? '' : 'none';
    const label = dimmable && on ? `${pct}` : '';
    if (this._elValue.firstChild.nodeType === Node.TEXT_NODE) this._elValue.firstChild.textContent = label;
    this._elSub.textContent = broken ? this._t('unavailable')
      : (on ? (dimmable ? this._t('onPct', pct) : this._t('on')) : this._t('off'));
    setText(this._elBadge, this._t('offline'));
    this._labelChips((p) => `${p.brightness_pct}%`);
    this._elPresets.style.display = cfg.show_presets && this._presets().length ? '' : 'none';
    Array.from(this._elPresets.children).forEach((button, i) => {
      button.disabled = !lightPresetAllowed(s, cfg.presets[i]);
      button.style.opacity = button.disabled ? '.35' : '';
    });
    if (this._sheetOpen) sheet().update(this._sheetOptions());
  }
}

/* ================================================================== *
 * Cover
 * ================================================================== */

class NsPanelCoverCard extends NsBaseCard {
  static get cardType() { return 'nspanel-cover-card'; }
  static get domain() { return 'cover'; }
  static get accent() { return '#7cc4ff'; }

  static getStubConfig(hass) {
    const found = hass && hass.states
      ? Object.keys(hass.states).find((e) => e.indexOf('cover.') === 0)
      : null;
    return { entity: found || 'cover.example', height: 200 };
  }

  static get defaultPresets() {
    return [
      { name: 'Open', i18n: 'coverPresetOpen', position: 100 },
      { name: 'Half', i18n: 'coverPresetHalf', position: 50 },
      { name: 'Shut', i18n: 'coverPresetShut', position: 0 },
    ];
  }

  _supports(bit) {
    const s = this._stateObj;
    const f = s && s.attributes ? (s.attributes.supported_features || 0) : 0;
    return (f & bit) !== 0;
  }

  /* value = how OPEN it is, 0..1 */
  _entityValue() {
    const s = this._stateObj;
    if (!s) return 0;
    const p = s.attributes.current_position;
    if (typeof p === 'number') return clamp(p / 100, 0, 1);
    return s.state === 'open' ? 1 : 0;
  }

  _build() {
    if (this._built || !this._config) return;
    this._built = true;
    const cfg = this._config;

    this.shadowRoot.innerHTML = `
      <style>${BASE_CSS}
        /* the fill descends from the top, the way a blind actually does */
        .slats {
          position: absolute;
          left: 0; right: 0; top: 0;
          height: 100%;
          background-image: repeating-linear-gradient(
            to bottom,
            rgba(0,0,0,.16) 0px,
            rgba(0,0,0,.16) 1px,
            rgba(0,0,0,0) 1px,
            rgba(0,0,0,0) 14px);
          pointer-events: none;
        }
      </style>
      <div class="card" style="--ns-height:${cfg.height}px;--ns-accent:${this._accent()};
        --ns-fill-strong:${tintStops(this._accent()).strong};
        --ns-fill-weak:${tintStops(this._accent()).weak}">
        <div class="fillwrap">
          <div class="fill from-top"><div class="slats"></div></div>
        </div>
        <div class="badge" hidden>Offline</div>
        <div class="content">
          <div class="row">
            <div class="icon"><ha-icon></ha-icon></div>
            <div class="value">0<small>%</small></div>
          </div>
          <div>
            <div class="name"></div>
            <div class="sub"></div>
            <div class="presets" hidden></div>
          </div>
        </div>
      </div>
    `;

    this._card = this.shadowRoot.querySelector('.card');
    this._elIcon = this.shadowRoot.querySelector('.icon ha-icon');
    this._elValue = this.shadowRoot.querySelector('.value');
    this._elName = this.shadowRoot.querySelector('.name');
    this._elSub = this.shadowRoot.querySelector('.sub');
    this._elBadge = this.shadowRoot.querySelector('.badge');
    this._elPresets = this.shadowRoot.querySelector('.presets');

    if (cfg.show_presets && cfg.presets.length) {
      this._elPresets.hidden = false;
      cfg.presets.slice(0, 4).forEach((p) => {
        const b = document.createElement('button');
        b.className = 'chip';
        b.type = 'button';
        b.textContent = this._presetLabel(p, `${p.position}%`);
        b.addEventListener('click', (e) => {
          e.stopPropagation();
          this._haptic('light');
          this._local = clamp(p.position / 100, 0, 1);
          this._localUntil = Date.now() + this._config.echo_ms;
          this._scheduleRender();
          this._commit(this._local);
        });
        b.addEventListener('pointerdown', (e) => e.stopPropagation());
        this._elPresets.appendChild(b);
      });
    }

    this._bindGestures(this._card);
  }

  /* A moving blind should stop, not reverse. That is what the button does on
     every physical remote, and it is what people reach for mid-travel. */
  _onTap() {
    const s = this._stateObj;
    if (s && (s.state === 'opening' || s.state === 'closing')) {
      this._call('cover', 'stop_cover');
      return;
    }
    this._call('cover', 'toggle');
  }

  _commit(v) {
    const pct = Math.round(v * 100);
    if (this._supports(4)) this._call('cover', 'set_cover_position', { position: pct });
    else if (pct > 50) this._call('cover', 'open_cover');
    else this._call('cover', 'close_cover');
  }

  _openSheet() {
    const s = this._stateObj;
    sheet().open({
      title: this._title(),
      state: this._stateText(s, Math.round(this._displayValue() * 100)),
      value: this._displayValue(),
      fromTop: true,
      accent: this._accent(),
      lang: this._lang,
      step: this._config.step,
      actions: [
        { label: this._t('coverOpen'), icon: 'mdi:arrow-up',
          run: () => this._call('cover', 'open_cover') },
        { label: this._t('coverStop'), icon: 'mdi:stop', primary: true, close: false,
          run: () => this._call('cover', 'stop_cover') },
        { label: this._t('coverClose'), icon: 'mdi:arrow-down',
          run: () => this._call('cover', 'close_cover') },
      ],
      onInput: (v) => {
        this._local = v;
        this._localUntil = Date.now() + this._config.echo_ms;
        this._scheduleRender();
      },
      onCommit: (v) => this._commit(v),
    });
  }

  _stateText(s, pct) {
    if (!s) return '';
    if (s.state === 'opening') return this._t('coverOpening');
    if (s.state === 'closing') return this._t('coverClosing');
    const p = pct === undefined ? s.attributes.current_position : pct;
    if (typeof p === 'number') {
      return p >= 99 ? this._t('open') : (p <= 0 ? this._t('closed') : this._t('coverPercentOpen', p));
    }
    return this._t(s.state === 'open' ? 'open' : 'closed');
  }

  _render() {
    if (!this._card) return;
    const cfg = this._config;
    const s = this._stateObj;
    const broken = isBroken(s);
    const v = this._displayValue();
    const pct = Math.round(v * 100);
    const moving = s && (s.state === 'opening' || s.state === 'closing');

    this._card.classList.toggle('unavailable', broken);
    this._card.classList.toggle('on', !broken && pct < 55);
    this._elBadge.hidden = !broken;

    // --ns-fill is the value, always; .fill.from-top turns it into coverage,
    // so at 62% open the blind covers the top 38%.
    this._card.style.setProperty('--ns-fill', String(broken ? 1 : v));
    this._card.style.setProperty('--ns-fill-opacity', broken ? '0' : '1');

    this._elIcon.setAttribute('icon', cfg.icon || (s && s.attributes.icon) ||
      (pct >= 99 ? 'mdi:blinds-open' : pct <= 0 ? 'mdi:blinds' : 'mdi:blinds-horizontal'));
    this._elName.textContent = this._title();

    if (this._valueShown !== pct || this._movingShown !== moving ||
        this._langShown !== this._lang) {
      this._valueShown = pct;
      this._movingShown = moving;
      this._langShown = this._lang;
      this._elValue.innerHTML = broken ? '&mdash;' : `${pct}<small>%</small>`;
      this._elSub.textContent = broken ? this._t('unavailable') : this._stateText(s, pct);
    }
    setText(this._elBadge, this._t('offline'));
    this._labelChips((p) => `${p.position}%`);
  }
}

/* ================================================================== *
 * Info cards - read-only, and deliberately not NsBaseCard
 *
 * A control card carries a gesture engine, a local-value echo window and a
 * hass diff pinned to one entity. A sensor card needs none of that and often
 * watches several entities at once, so it gets its own smaller base rather
 * than inheriting machinery it would have to switch off.
 *
 * What it does share: the diff (widened to a list), the rAF-coalesced render,
 * build-once DOM, and BASE_CSS.
 * ================================================================== */

const INFO_CSS = `
.card.info { cursor: default; }

/* one number, read from across the room */
.big {
  font-size: 64px;
  font-weight: 700;
  line-height: 1;
  letter-spacing: -0.03em;
  font-variant-numeric: tabular-nums;
}
.big small { font-size: 26px; font-weight: 600; opacity: .7; margin-left: 3px; }

/* a row of 2-4 readings */
.strip { display: flex; gap: 10px; height: 100%; align-items: stretch; pointer-events: auto; }
.cell {
  flex: 1 1 0;
  min-width: 0;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 6px;
  background: rgba(255,255,255,.06);
  border-radius: 16px;
  padding: 12px 10px;
  cursor: pointer;
}
.cell ha-icon { --mdc-icon-size: 22px; color: var(--ns-muted); }
.cell .cv {
  font-size: 30px;
  font-weight: 700;
  line-height: 1;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.cell .cv small { font-size: 15px; font-weight: 600; opacity: .65; margin-left: 1px; }
.cell .cl {
  font-size: 13px;
  color: var(--ns-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
/* its state_entity is on. The number stays white: it is what you read from
   across the room, and the tile, icon and name say "on" without it. */
.cell.lit { background: var(--ns-accent-dim); }
.cell.lit ha-icon, .cell.lit .cl { color: var(--ns-accent); }

/* the status grid */
.grid {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-content: flex-start;
  overflow: hidden;
  pointer-events: auto;
}
.tile {
  /* (100% - the gaps) / columns. One rule for 1, 2 or 3 across, rather than a
     class per width. shrink 0 or the tiles squeeze onto one row instead of
     wrapping, and a 90px target is not a target on a wall panel. */
  flex: 1 0 calc((100% - (var(--ns-cols, 2) - 1) * 10px) / var(--ns-cols, 2));
  min-width: 0;
  height: 62px;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 0 12px;
  border: 0;
  border-radius: 14px;
  background: rgba(255,255,255,.06);
  color: var(--ns-text);
  font-family: inherit;
  text-align: left;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
  touch-action: manipulation;
  transition: transform .1s ease-out;
}
.tile:active { transform: scale(.97); }
.tile.alert { background: var(--ns-accent-dim); }
.tile ha-icon { --mdc-icon-size: 24px; color: var(--ns-muted); flex: none; }
.tile.alert ha-icon { color: var(--ns-accent); }
.tile .tt { min-width: 0; }
.tile .tn {
  font-size: 15px;
  font-weight: 600;
  line-height: 18px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.tile .ts {
  font-size: 12px;
  line-height: 16px;
  color: var(--ns-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.tile.alert .ts { color: var(--ns-accent); }
.tile.alert.own .tn { color: var(--ns-accent); }
.grid[data-cols="3"] .tile { padding: 0 8px; gap: 8px; }
.grid[data-cols="3"] .tile ha-icon { --mdc-icon-size: 20px; }
.grid[data-cols="3"] .tile .tn { font-size: 14px; }

/* nothing is wrong, and that is the whole message */
.clear {
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  color: var(--ns-muted);
}
.clear ha-icon { --mdc-icon-size: 44px; color: var(--ns-accent); }
.clear div { font-size: 18px; font-weight: 600; }

/* clock */
.clock-t {
  font-size: 88px;
  font-weight: 700;
  line-height: 1;
  letter-spacing: -0.04em;
  font-variant-numeric: tabular-nums;
}
.clock-t small { font-size: 34px; font-weight: 600; opacity: .55; margin-left: 4px; }
.clock-d { font-size: 20px; font-weight: 600; color: var(--ns-muted); margin-top: 10px; }
/* the weather beside it, 6 to 4. The time then has less than a card's width,
   so it shrinks to what it says: --em is how wide that is in ems, and cqi is a
   percent of the column (container units are in the Chromium 108 baseline). */
.clock-layout.wx { display: flex; align-items: center; gap: 16px; }
.wx .clock-main { flex: 6 1 0; min-width: 0; container-type: inline-size; }
.wx .clock-t { font-size: min(88px, calc(100cqi / var(--em))); white-space: nowrap; }
.wx .clock-t small { font-size: .386em; }
.wx .clock-d { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.clock-weather {
  flex: 4 1 0;
  min-width: 0;
  text-align: center;
  border-left: 1px solid var(--ns-line);
  padding-left: 12px;
}
.clock-weather-icon { --mdc-icon-size: 40px; }
.clock-weather-temp { font-size: 32px; font-weight: 700; }
.clock-weather-condition { font-size: 14px; color: var(--ns-muted); }
.clock-weather-wind { font-size: 13px; color: var(--ns-muted); }

/* weather forecast strip */
.fc { display: flex; gap: 8px; margin-top: 14px; }
.fc .d {
  flex: 1 1 0;
  min-width: 0;
  background: rgba(255,255,255,.06);
  border-radius: 12px;
  padding: 8px 2px 10px;
  text-align: center;
}
.fc .dd { font-size: 12px; color: var(--ns-muted); }
.fc ha-icon { --mdc-icon-size: 22px; margin: 2px 0; }
.fc .dt { font-size: 15px; font-weight: 700; font-variant-numeric: tabular-nums; }
.fc .dt span { font-weight: 500; opacity: .55; margin-left: 2px; }
/* the rain under the temperature: blue when it is worth noticing */
.fc .dr {
  margin-top: 3px; font-size: 12px; font-weight: 600; line-height: 14px;
  color: var(--ns-muted); font-variant-numeric: tabular-nums; letter-spacing: -0.02em;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.fc .dr.wet { color: #7cc4ff; }
.fconly .row, .fconly .sub { display: none; }
.fconly .content { justify-content: center; }
.fconly .fc { margin-top: 10px; }
`;

/* Icons by device_class, so a sensor card with no icon still looks like the
   thing it measures. */
const CLASS_ICONS = {
  temperature: 'mdi:thermometer',
  humidity: 'mdi:water-percent',
  pressure: 'mdi:gauge',
  power: 'mdi:flash',
  energy: 'mdi:lightning-bolt',
  battery: 'mdi:battery',
  illuminance: 'mdi:brightness-5',
  carbon_dioxide: 'mdi:molecule-co2',
  wind_speed: 'mdi:weather-windy',
  moisture: 'mdi:water-alert',
  door: 'mdi:door-open',
  window: 'mdi:window-open',
  garage_door: 'mdi:garage-open',
  motion: 'mdi:motion-sensor',
  smoke: 'mdi:smoke-detector',
  problem: 'mdi:alert',
  occupancy: 'mdi:account',
};

function deviceClass(stateObj) {
  return (stateObj && stateObj.attributes && stateObj.attributes.device_class) || null;
}

/* Openable things get an icon per state - a door-open glyph next to the word
   "Closed" is the kind of detail that makes a panel feel wrong at a glance. */
const STATE_ICONS = {
  door: ['mdi:door-closed', 'mdi:door-open'],
  window: ['mdi:window-closed', 'mdi:window-open'],
  garage_door: ['mdi:garage', 'mdi:garage-open'],
  opening: ['mdi:door-closed', 'mdi:door-open'],
  motion: ['mdi:motion-sensor-off', 'mdi:motion-sensor'],
};

function classIcon(stateObj, entityId) {
  const c = deviceClass(stateObj);
  const state = stateObj ? stateObj.state : '';
  const open = state === 'on' || state === 'open' || state === 'opening';
  if (c && STATE_ICONS[c]) return STATE_ICONS[c][open ? 1 : 0];
  if (c && CLASS_ICONS[c]) return CLASS_ICONS[c];
  const domain = entityId ? entityId.split('.')[0] : '';
  if (domain === 'lock') return state === 'locked' ? 'mdi:lock' : 'mdi:lock-open';
  if (domain === 'cover') {
    return c === 'garage' || c === 'garage_door'
      ? (open ? 'mdi:garage-open' : 'mdi:garage')
      : 'mdi:window-shutter';
  }
  if (domain === 'person' || domain === 'device_tracker') return 'mdi:account';
  return 'mdi:eye-outline';
}

/* A number if the state is one, otherwise null - which is the difference
   between "22.4" and "unavailable" everywhere below. */
function numeric(stateObj) {
  if (!stateObj) return null;
  const n = parseFloat(stateObj.state);
  return isNaN(n) ? null : n;
}

function unitOf(stateObj) {
  return (stateObj && stateObj.attributes &&
    stateObj.attributes.unit_of_measurement) || '';
}

/* Round for display. Default: one decimal below 100, none above, because
   three decimals of humidity is noise at arm's length. */
function fmt(n, decimals) {
  if (n === null || n === undefined) return '—';
  const d = decimals === null || decimals === undefined
    ? (Math.abs(n) >= 100 || Math.round(n) === n ? 0 : 1)
    : decimals;
  // -0.001 rounds to "-0.00"; nothing is not less than nothing
  return n.toFixed(d).replace(/^-(0(?:\.0+)?)$/, '$1');
}

/* severity: [{above: 800, color: '#f87171'}, {below: 0, color: '#4ade80'}, ...].
   Last match wins, so the list reads top to bottom the way a person would say
   it. An entry with both is a band. Returns the entry, or null. */
function severityMatch(list, n) {
  if (!Array.isArray(list) || n === null || n === undefined) return null;
  let hit = null;
  list.forEach((s) => {
    if (!s) return;
    const above = typeof s.above === 'number';
    const below = typeof s.below === 'number';
    if (!above && !below) return;
    if ((!above || n > s.above) && (!below || n < s.below)) hit = s;
  });
  return hit;
}

function moreInfo(node, entityId) {
  fireEvent(node, 'hass-more-info', { entityId });
}

/* A `tap_action` in Home Assistant's own shape - the one Mushroom and the
   built-in cards take - so a config written for those moves across unchanged.
   Only an object with an `action` counts; anything else means "not set", and
   the card does what it did before. */
function hasAction(a) {
  return !!a && typeof a === 'object' && typeof a.action === 'string';
}

/* Inside the HA frontend the action is handed to HA itself through the
   `hass-action` event: that is exactly the code path Mushroom uses, so
   `confirmation`, `assist`, `fire-dom-event` and whatever HA adds next all
   work without a line of ours. Outside it - the kiosk page, the bench - nothing
   listens for that event, so the actions that make sense without a frontend
   are run here. `navigate` is not one of them: there are no views to go to. */
function runAction(node, hass, entityId, action) {
  if (customElements.get('home-assistant')) {
    fireEvent(node, 'hass-action', {
      config: { entity: entityId, tap_action: action },
      action: 'tap',
    });
    return;
  }
  switch (action.action) {
    case 'more-info':
      moreInfo(node, action.entity || entityId);
      break;
    case 'toggle':
      if (hass && entityId) hass.callService('homeassistant', 'toggle', { entity_id: entityId });
      break;
    case 'perform-action':
    case 'call-service': {
      const name = String(action.perform_action || action.service || '');
      const dot = name.indexOf('.');
      if (!hass || dot < 1) break;
      // The kiosk's callService has no target argument; HA takes the same keys
      // as service data, so the target is folded in.
      hass.callService(name.slice(0, dot), name.slice(dot + 1),
        Object.assign({}, action.data || action.service_data, action.target));
      break;
    }
    case 'url':
      if (action.url_path) window.open(action.url_path);
      break;
    default:
      break;
  }
}

class NsInfoCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this._built = false;
    this._raf = null;
  }

  /* Cards that need an entity say so; the clock does not. */
  static get requiresEntity() { return true; }
  static get accent() { return '#7cc4ff'; }
  static get defaultOptions() { return {}; }
  static getConfigElement() { return document.createElement(this.cardType + '-editor'); }

  setConfig(config) {
    if (this.constructor.requiresEntity && (!config || !config.entity)) {
      throw new Error(`${this.constructor.cardType}: an "entity" is required`);
    }
    this._config = Object.assign({
      title: null,
      name: null,
      icon: null,
      height: 200,
      accent: null,
      more_info: true,
    }, this.constructor.defaultOptions, config || {});
    this._built = false;
    this._teardown();
    if (this.shadowRoot) this._build();
    if (this._hass) this._sync();
  }

  /* Every entity this card draws. The base diff walks the list, so a card that
     reads several entities overrides this and not the diff itself. */
  _entityIds() {
    return this._config && this._config.entity ? [this._config.entity] : [];
  }

  set hass(hass) {
    const prev = this._hass;
    this._hass = hass;
    // resolved once per hass; a change of language re-renders like a state would
    const lang = langOf(hass);
    const relang = lang !== this._lang;
    this._lang = lang;
    if (!this._config) return;
    this._afterHass(prev);
    if (prev && !relang) {
      const ids = this._entityIds();
      let changed = false;
      for (let i = 0; i < ids.length; i++) {
        if (prev.states[ids[i]] !== hass.states[ids[i]]) { changed = true; break; }
      }
      if (!changed) return;
    }
    this._sync();
  }

  get hass() { return this._hass; }

  /* For cards that want the connection rather than the states - the weather
     forecast subscription. Runs on every hass, changed entities or not. */
  _afterHass() {}

  getCardSize() { return Math.max(2, Math.round(this._config.height / 50)); }
  getLayoutOptions() { return { grid_rows: this.getCardSize(), grid_columns: 6 }; }

  connectedCallback() { this._build(); if (this._hass) this._sync(); }
  disconnectedCallback() { this._teardown(); }

  /* Timers and subscriptions are released here, so no card leaks one. */
  _teardown() {}

  get _stateObj() {
    return this._hass && this._config ? this._hass.states[this._config.entity] : null;
  }

  _state(id) { return this._hass ? this._hass.states[id] : null; }

  /* A word in the Home Assistant user's language. */
  _t(key, ...args) { return tr(this._lang, key, ...args); }

  _accent() { return cssColor(this._config.accent || this.constructor.accent); }

  _title() {
    const s = this._stateObj;
    return this._config.title || this._config.name ||
      friendly(s, this._config && this._config.entity);
  }

  _scheduleRender() {
    if (this._raf !== null) return;
    this._raf = requestAnimationFrame(() => {
      this._raf = null;
      this._render();
    });
  }

  _sync() { this._scheduleRender(); }

  /* Tap on a read-only card opens HA's own more-info dialog, which is where
     history and settings already live. Nothing worth reimplementing. */
  _bindMoreInfo(surface, entityIdFn) {
    surface.addEventListener('click', () => {
      const id = entityIdFn ? entityIdFn() : this._config.entity;
      this._tap(id);
    });
  }

  /* What a tap on `entityId` does. A `tap_action` wins - the item's own, then
     the card's - so a reading can double as a switch for the thing it
     measures; without one it is more-info, and `more_info: false` turns that
     off. Only the cards whose defaults list `tap_action` read it, so the option
     cannot quietly work on a card whose README and editor do not offer it. */
  _tap(entityId, itemAction) {
    const own = 'tap_action' in this.constructor.defaultOptions
      ? this._config.tap_action : null;
    const action = hasAction(itemAction) ? itemAction : (hasAction(own) ? own : null);
    if (action) {
      runAction(this, this._hass, entityId, action);
      return;
    }
    if (this._config.more_info && entityId) moreInfo(this, entityId);
  }

  /* The opening of every info card's shadow DOM: tokens, height, accent. */
  /* A card with CSS of its own returns it here; _shell puts it after INFO_CSS
     so it can override. Forgetting this leaves a card's markup completely
     unstyled, which looks like a layout bug rather than a missing stylesheet. */
  static get extraCss() { return ''; }

  _shell(extraClass) {
    const tint = tintStops(this._accent());
    return `
      <style>${BASE_CSS}${INFO_CSS}${this.constructor.extraCss}</style>
      <div class="card info ${extraClass || ''}"
        style="--ns-height:${this._config.height}px;--ns-accent:${this._accent()};
          --ns-accent-dim:${tint.weak};
          --ns-fill-strong:${tint.strong};--ns-fill-weak:${tint.weak}">
    `;
  }
}

/* ================================================================== *
 * Sensor card - one reading, as large as the card allows
 * ================================================================== */

class NsPanelSensorCard extends NsInfoCard {
  static get cardType() { return 'nspanel-sensor-card'; }
  static get accent() { return '#7cc4ff'; }
  static get defaultOptions() {
    return {
      decimals: null, unit: null, min: null, max: null, bar: null,
      severity: null, secondary: null, tap_action: null,
    };
  }

  static getStubConfig(hass) {
    const found = hass && hass.states
      ? Object.keys(hass.states).find((e) => e.indexOf('sensor.') === 0)
      : null;
    return { entity: found || 'sensor.example', height: 160 };
  }

  _entityIds() {
    const ids = [this._config.entity];
    if (this._config.secondary) ids.push(this._config.secondary);
    return ids;
  }

  /* A bar needs both ends of a range; asking for one without them is a config
     mistake worth ignoring rather than crashing over. */
  _hasBar() {
    const c = this._config;
    if (c.bar === false) return false;
    return typeof c.min === 'number' && typeof c.max === 'number';
  }

  _severityColour(n) {
    const hit = severityMatch(this._config.severity, n);
    return hit ? (hit.color || hit.colour || null) : null;
  }

  _build() {
    if (this._built || !this._config) return;
    this._built = true;
    this.shadowRoot.innerHTML = `
      ${this._shell()}
        <div class="fillwrap"><div class="fill"></div></div>
        <div class="badge" hidden>Offline</div>
        <div class="content">
          <div class="row"><div class="icon"><ha-icon></ha-icon></div></div>
          <div>
            <div class="big"></div>
            <div class="name"></div>
            <div class="sub"></div>
          </div>
        </div>
      </div>
    `;
    this._card = this.shadowRoot.querySelector('.card');
    this._elIcon = this.shadowRoot.querySelector('ha-icon');
    this._elValue = this.shadowRoot.querySelector('.big');
    this._elName = this.shadowRoot.querySelector('.name');
    this._elSub = this.shadowRoot.querySelector('.sub');
    this._elBadge = this.shadowRoot.querySelector('.badge');
    if (!this._hasBar()) this.shadowRoot.querySelector('.fillwrap').hidden = true;
    this._bindMoreInfo(this._card);
  }

  _render() {
    if (!this._card) return;
    const cfg = this._config;
    const s = this._stateObj;
    const broken = isBroken(s);
    const n = numeric(s);

    this._card.classList.toggle('unavailable', broken);
    this._elBadge.hidden = !broken;

    const sev = this._severityColour(n);
    if (sev !== this._sevShown) {
      this._sevShown = sev;
      const accent = sev ? cssColor(sev) : this._accent();
      const tint = tintStops(accent);
      this._card.style.setProperty('--ns-accent', accent);
      this._card.style.setProperty('--ns-fill-strong', tint.strong);
      this._card.style.setProperty('--ns-fill-weak', tint.weak);
    }

    if (this._hasBar()) {
      const v = clamp((n - cfg.min) / (cfg.max - cfg.min), 0, 1);
      this._card.style.setProperty('--ns-fill', String(broken || n === null ? 0 : v));
      this._card.style.setProperty('--ns-fill-opacity', broken || n === null ? '0' : '1');
    }

    this._elIcon.setAttribute('icon',
      cfg.icon || (s && s.attributes.icon) || classIcon(s, cfg.entity));
    this._elName.textContent = this._title();

    const unit = cfg.unit === null || cfg.unit === undefined ? unitOf(s) : cfg.unit;
    const text = broken ? '—' : (n === null ? (s ? s.state : '—') : fmt(n, cfg.decimals));
    const stamp = text + '|' + unit;
    if (this._textShown !== stamp) {
      this._textShown = stamp;
      this._elValue.innerHTML = unit && !broken ? `${text}<small>${unit}</small>` : text;
    }

    setText(this._elBadge, this._t('offline'));
    const sec = cfg.secondary ? this._state(cfg.secondary) : null;
    const subText = broken ? this._t('unavailable')
      : (sec ? `${friendly(sec, cfg.secondary)} ${fmt(numeric(sec), null)}${unitOf(sec)}` : '');
    if (this._subShown !== subText) {
      this._subShown = subText;
      this._elSub.textContent = subText;
      this._elSub.hidden = !subText;
    }
  }
}

/* ================================================================== *
 * Sensors card - two to four readings side by side
 *
 * The density card. Four separate sensor cards do not fit a Pro 86 page; one
 * of these does, without shrinking any of the numbers below legible.
 * ================================================================== */

class NsPanelSensorsCard extends NsInfoCard {
  static get cardType() { return 'nspanel-sensors-card'; }
  static get requiresEntity() { return false; }
  static get accent() { return '#7cc4ff'; }
  static get defaultOptions() { return { entities: [], show_icons: true, tap_action: null }; }

  static getStubConfig(hass) {
    const found = hass && hass.states
      ? Object.keys(hass.states).filter((e) => e.indexOf('sensor.') === 0).slice(0, 3)
      : [];
    return { entities: found.length ? found : ['sensor.example'], height: 130 };
  }

  setConfig(config) {
    super.setConfig(config);
    if (!this._items.length) {
      throw new Error(`${this.constructor.cardType}: "entities" needs at least one entity`);
    }
  }

  /* Each item is either "sensor.x" or {entity, name, icon, unit, decimals,
     tap_action, state_entity, color}. */
  get _items() {
    const list = Array.isArray(this._config.entities) ? this._config.entities : [];
    return list
      .map((it) => (typeof it === 'string' ? { entity: it } : it))
      .filter((it) => it && it.entity)
      .slice(0, 4);
  }

  _entityIds() {
    const ids = [];
    this._items.forEach((i) => {
      ids.push(i.entity);
      if (i.state_entity) ids.push(i.state_entity);
    });
    return ids;
  }

  /* Only a `state_entity` lights a reading. Falling back to the reading's own
     entity, as the button card does, would light every binary_sensor that is
     on in dashboards that never asked for it. */
  _lit(item) {
    const s = item.state_entity ? this._state(item.state_entity) : null;
    return !!s && s.state === 'on';
  }

  _build() {
    if (this._built || !this._config) return;
    this._built = true;
    this.shadowRoot.innerHTML = `
      ${this._shell()}
        <div class="content"><div class="strip"></div></div>
      </div>
    `;
    this._card = this.shadowRoot.querySelector('.card');
    const strip = this.shadowRoot.querySelector('.strip');

    this._cells = this._items.map((item) => {
      const cell = document.createElement('div');
      cell.className = 'cell';
      // a colour of its own: the lit state uses it instead of the card's accent
      if (item.color) {
        cell.style.setProperty('--ns-accent', cssColor(item.color));
        cell.style.setProperty('--ns-accent-dim', tintStops(item.color).weak);
      }
      cell.innerHTML = (this._config.show_icons ? '<ha-icon></ha-icon>' : '') +
        '<div class="cv"></div><div class="cl"></div>';
      cell.addEventListener('click', () => this._tap(item.entity, item.tap_action));
      strip.appendChild(cell);
      return {
        item,
        el: cell,
        icon: cell.querySelector('ha-icon'),
        value: cell.querySelector('.cv'),
        label: cell.querySelector('.cl'),
      };
    });
  }

  _render() {
    if (!this._cells) return;
    this._cells.forEach((c) => {
      const s = this._state(c.item.entity);
      const broken = isBroken(s);
      const n = numeric(s);
      const unit = c.item.unit === undefined || c.item.unit === null
        ? unitOf(s) : c.item.unit;
      const text = broken ? '—'
        : (n === null ? (s ? s.state : '—') : fmt(n, c.item.decimals));
      c.value.innerHTML = unit && !broken ? `${text}<small>${unit}</small>` : text;
      c.label.textContent = c.item.name || friendly(s, c.item.entity);
      c.el.classList.toggle('lit', this._lit(c.item));
      if (c.icon) {
        c.icon.setAttribute('icon',
          c.item.icon || (s && s.attributes.icon) || classIcon(s, c.item.entity));
      }
    });
  }
}

/* ================================================================== *
 * Button card - scenes, scripts, automations
 *
 * Every other card in this bundle reflects a state. A script or a scene has
 * none: you press "Goodnight", the house does fifteen things over the next
 * minute, and the entity you pressed looks exactly as it did before. So this
 * card's whole design problem is feedback - the panel has to say "yes, that
 * landed" itself, because the state will not say it.
 *
 * It does that three ways: the press scales the button (transform, so it is
 * free), a haptic fires, and the button holds an accent tick for a second and
 * a bit afterwards. A script that does report `on` while it runs keeps the
 * accent for as long as it is running.
 *
 * The other half of the problem is misfires. "Goodnight" at four in the
 * afternoon is a genuinely annoying thing to do to a household, and a wall
 * panel is exactly the sort of thing people brush past. `confirm: true` makes
 * a button ask for a second tap.
 * ================================================================== */

const BUTTON_CSS = `
.pad {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  flex: 1 1 auto;
  min-height: 0;
  align-content: stretch;
  pointer-events: auto;
}
.btn {
  /* (100% - the gaps) / columns, and shrink 0 - otherwise four buttons squeeze
     onto one row instead of wrapping, and a 60px-wide target is not a target
     on a wall panel. */
  flex: 1 0 calc((100% - (var(--ns-cols, 2) - 1) * 10px) / var(--ns-cols, 2));
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 8px;
  border: 0;
  border-radius: 18px;
  background: var(--ns-surface-2);
  color: var(--ns-text);
  font-family: inherit;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
  touch-action: manipulation;
  transition: transform .1s ease-out;
}
.btn:active { transform: scale(.96); }
.btn ha-icon { --mdc-icon-size: 40px; color: var(--ns-muted); flex: none; }
.btn .bl {
  font-size: 18px;
  font-weight: 600;
  line-height: 22px;
  letter-spacing: -0.01em;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
/* fired, running, or waiting for the second tap - all three are "this button
   is what you are dealing with right now" */
.btn.hot { background: var(--ns-accent-dim); }
.btn.hot ha-icon, .btn.hot .bl { color: var(--ns-accent); }
.btn.ask .bl { color: var(--ns-accent); }
/* three across is narrow; shrink to stay readable rather than clipped */
.pad[data-cols="3"] .btn ha-icon { --mdc-icon-size: 32px; }
.pad[data-cols="3"] .btn .bl { font-size: 15px; line-height: 19px; }
/* icon only: the icon takes the room the name had */
.btn.nolabel .bl { display: none; }
.btn.nolabel ha-icon { --mdc-icon-size: 48px; }
.pad[data-cols="3"] .btn.nolabel ha-icon { --mdc-icon-size: 40px; }
.btn[disabled] { opacity: .45; }
`;

/* What to call for a bare entity, by domain. Anything not listed toggles,
   which is the right answer for lights, switches, fans and input_booleans. */
const BUTTON_SERVICE = {
  script: ['script', 'turn_on'],
  scene: ['scene', 'turn_on'],
  automation: ['automation', 'trigger'],
  button: ['button', 'press'],
  input_button: ['input_button', 'press'],
  vacuum: ['vacuum', 'start'],
};

const BUTTON_ICONS = {
  script: 'mdi:script-text-outline',
  scene: 'mdi:palette-outline',
  automation: 'mdi:robot-outline',
};

class NsPanelButtonCard extends NsInfoCard {
  static get cardType() { return 'nspanel-button-card'; }
  static get extraCss() { return BUTTON_CSS; }
  static get requiresEntity() { return false; }
  static get accent() { return '#8ddba4'; }
  static get defaultOptions() {
    return {
      buttons: [], columns: 2, haptics: true, confirm: false,
      // null: "Tap again" in the user's language
      confirm_text: null, feedback_ms: 1200, more_info: true, show_name: true,
    };
  }

  /* 1, 2 or 3 across, and never more than there are buttons: a half-width
     button with empty space beside it just looks like a mistake, and the
     compact styling belongs to three across. */
  get _columns() {
    const cols = clamp(Math.round(this._config.columns) || 2, 1, 3);
    return Math.max(1, Math.min(cols, this._items.length));
  }

  static getStubConfig(hass) {
    const found = hass && hass.states
      ? Object.keys(hass.states).find((e) => e.indexOf('script.') === 0 ||
          e.indexOf('scene.') === 0)
      : null;
    return { entity: found || 'script.example', height: 140 };
  }

  setConfig(config) {
    super.setConfig(config);
    if (!this._items.length) {
      throw new Error(
        `${this.constructor.cardType}: needs an "entity", or "buttons" with at least one`);
    }
  }

  /* One button from `entity`, or a list from `buttons`. The shorthand exists
     because a single big button is the common case and should not need a
     list to say so. */
  get _items() {
    const cfg = this._config;
    const list = Array.isArray(cfg.buttons) && cfg.buttons.length
      ? cfg.buttons
      : (cfg.entity ? [{ entity: cfg.entity, name: cfg.title || cfg.name, icon: cfg.icon }] : []);
    return list
      .map((it) => (typeof it === 'string' ? { entity: it } : it))
      .filter((it) => it && (it.entity || it.service))
      .slice(0, 6);
  }

  _entityIds() {
    const ids = [];
    this._items.forEach((i) => {
      if (i.entity) ids.push(i.entity);
      if (i.state_entity) ids.push(i.state_entity);
    });
    return ids;
  }

  /* What lights the button: `state_entity` when given, else the button's own
     entity - a running script, a switch or boolean that is on. */
  _lit(item) {
    const id = item.state_entity || item.entity;
    const s = id ? this._state(id) : null;
    return !!s && s.state === 'on';
  }

  _showName(item) {
    return item.show_name === undefined ? !!this._config.show_name : !!item.show_name;
  }

  _teardown() {
    (this._timers || []).forEach((t) => clearTimeout(t));
    this._timers = [];
  }

  _later(fn, ms) {
    this._timers = this._timers || [];
    const t = setTimeout(fn, ms);
    this._timers.push(t);
    return t;
  }

  _label(item) {
    const s = item.entity ? this._state(item.entity) : null;
    return item.name || friendly(s, item.entity) || this._t('run');
  }

  _icon(item) {
    const s = item.entity ? this._state(item.entity) : null;
    if (item.icon) return item.icon;
    if (s && s.attributes && s.attributes.icon) return s.attributes.icon;
    const domain = item.entity ? item.entity.split('.')[0] : '';
    return BUTTON_ICONS[domain] || 'mdi:gesture-tap-button';
  }

  _fire(item) {
    const parts = item.service ? item.service.split('.') : null;
    const byDomain = item.entity ? BUTTON_SERVICE[item.entity.split('.')[0]] : null;
    const domain = parts ? parts[0] : (byDomain ? byDomain[0] : 'homeassistant');
    const service = parts ? parts[1] : (byDomain ? byDomain[1] : 'toggle');
    const data = Object.assign({}, item.data || {});
    if (item.entity && !data.entity_id) data.entity_id = item.entity;
    if (this._hass) this._hass.callService(domain, service, data);
  }

  _press(b) {
    if (this._config.haptics) haptic(this, 'light');

    // confirm: the first tap arms, the second fires. The armed state times out
    // on its own so a half-pressed button never sits there waiting.
    const wants = b.item.confirm === undefined ? this._config.confirm : b.item.confirm;
    if (wants && !b.armed) {
      b.armed = true;
      b.el.classList.add('ask');
      b.label.textContent = b.item.confirm_text ||
        (this._config.confirm_text == null ? this._t('tapAgain') : this._config.confirm_text);
      this._later(() => {
        b.armed = false;
        b.el.classList.remove('ask');
        this._scheduleRender();
      }, 3000);
      return;
    }
    b.armed = false;
    b.el.classList.remove('ask');

    this._fire(b.item);

    // The acknowledgement. Nothing in the state will confirm this for us, so
    // it is on unless asked otherwise: 0 is no tick at all, for a switch that
    // answers with its own state. Per button, then the card.
    const ms = Number(b.item.feedback_ms ?? this._config.feedback_ms);
    if (ms > 0) {
      b.fired = true;
      b.el.classList.add('hot');
      this._later(() => {
        b.fired = false;
        this._scheduleRender();
      }, ms);
    }
    this._scheduleRender();
  }

  _build() {
    if (this._built || !this._config) return;
    this._built = true;
    this.shadowRoot.innerHTML = `
      ${this._shell()}
        <div class="content"><div class="pad"></div></div>
      </div>
    `;
    this._card = this.shadowRoot.querySelector('.card');
    const pad = this.shadowRoot.querySelector('.pad');
    const items = this._items;
    pad.style.setProperty('--ns-cols', String(this._columns));
    pad.setAttribute('data-cols', String(this._columns));

    this._btns = items.map((item) => {
      const el = document.createElement('button');
      el.className = 'btn' + (this._showName(item) ? '' : ' nolabel');
      // a colour of its own: the lit state uses it instead of the card's accent
      if (item.color) {
        el.style.setProperty('--ns-accent', cssColor(item.color));
        el.style.setProperty('--ns-accent-dim', tintStops(item.color).weak);
      }
      el.innerHTML = '<ha-icon></ha-icon><div class="bl"></div>';
      const b = {
        item, el,
        icon: el.querySelector('ha-icon'),
        label: el.querySelector('.bl'),
        armed: false,
        fired: false,
      };
      el.addEventListener('click', () => this._press(b));
      // A long-press opens more-info on the entity behind the button, which is
      // where you go to find out why the scene did not do what you expected.
      el.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        if (item.entity && this._config.more_info) moreInfo(this, item.entity);
      });
      pad.appendChild(el);
      return b;
    });
  }

  _render() {
    if (!this._btns) return;
    this._btns.forEach((b) => {
      const s = b.item.entity ? this._state(b.item.entity) : null;
      // Not isBroken(): that counts `unknown` as broken, which is the normal
      // resting state of a scene or a button that has never been fired. Only a
      // missing or unavailable entity is actually a dead button.
      const broken = b.item.entity ? (!s || s.state === 'unavailable') : false;

      b.el.classList.toggle('hot', b.fired || this._lit(b.item));
      if (broken) b.el.setAttribute('disabled', ''); else b.el.removeAttribute('disabled');

      const icon = broken ? 'mdi:alert-circle-outline'
        : (b.fired ? 'mdi:check' : this._icon(b.item));
      b.icon.setAttribute('icon', icon);
      if (!b.armed) b.label.textContent = this._label(b.item);
    });
  }
}

/* ================================================================== *
 * Switch card - things that are on or off
 *
 * The button card fires and forgets; this one reflects. A tile per
 * switch, lit in the accent while it is on, and the tap is echoed at once
 * so a slow round-trip never shows the old state under a finger.
 * ================================================================== */

const SWITCH_CSS = `
.btn .st { font-size: 14px; line-height: 18px; color: var(--ns-muted); }
.btn.nostate .st { display: none; }
.btn.on { background: var(--ns-accent-dim); }
.btn.on ha-icon, .btn.on .bl { color: var(--ns-accent); }
.pad[data-cols="3"] .btn .st { font-size: 13px; line-height: 16px; }
`;

/* What the entity picker offers, and what the card is for: anything whose
   whole story is on or off. Lights have their own card. */
const SWITCH_DOMAINS = ['switch', 'input_boolean', 'fan', 'automation', 'humidifier', 'siren', 'remote'];

/* [on, off] icons by domain, for entities that carry none of their own */
const SWITCH_ICONS = {
  switch: ['mdi:toggle-switch-variant', 'mdi:toggle-switch-variant-off'],
  input_boolean: ['mdi:toggle-switch-variant', 'mdi:toggle-switch-variant-off'],
  fan: ['mdi:fan', 'mdi:fan-off'],
  automation: ['mdi:robot', 'mdi:robot-off'],
  humidifier: ['mdi:air-humidifier', 'mdi:air-humidifier-off'],
  siren: ['mdi:bullhorn', 'mdi:bullhorn-outline'],
  remote: ['mdi:remote', 'mdi:remote-off'],
};

class NsPanelSwitchCard extends NsInfoCard {
  static get cardType() { return 'nspanel-switch-card'; }
  static get extraCss() { return BUTTON_CSS + SWITCH_CSS; }
  static get requiresEntity() { return false; }
  static get accent() { return '#ffb74a'; }
  static get defaultOptions() {
    return {
      switches: [], columns: 2, haptics: true, echo_ms: 1500,
      // null: On / Off in the user's language
      on_text: null, off_text: null, more_info: true, show_name: true, show_state: true,
    };
  }

  get _columns() {
    const cols = clamp(Math.round(this._config.columns) || 2, 1, 3);
    return Math.max(1, Math.min(cols, this._items.length));
  }

  static getStubConfig(hass) {
    const found = hass && hass.states
      ? Object.keys(hass.states).find((e) => e.indexOf('switch.') === 0 ||
          e.indexOf('input_boolean.') === 0)
      : null;
    return { entity: found || 'switch.example', height: 140 };
  }

  setConfig(config) {
    super.setConfig(config);
    if (!this._items.length) {
      throw new Error(
        `${this.constructor.cardType}: needs an "entity", or "switches" with at least one`);
    }
  }

  /* One switch from `entity`, or a list from `switches`, like the button card. */
  get _items() {
    const cfg = this._config;
    const list = Array.isArray(cfg.switches) && cfg.switches.length
      ? cfg.switches
      : (cfg.entity ? [{ entity: cfg.entity, name: cfg.title || cfg.name, icon: cfg.icon, detail_entity: cfg.detail_entity }] : []);
    return list
      .map((it) => (typeof it === 'string' ? { entity: it } : it))
      .filter((it) => it && it.entity)
      .slice(0, 6);
  }

  _entityIds() { return this._items.map((i) => i.entity); }

  _teardown() {
    (this._gestureCleanups || []).forEach((cancel) => cancel());
    this._gestureCleanups = [];
    (this._timers || []).forEach((t) => clearTimeout(t));
    this._timers = [];
  }

  _later(fn, ms) {
    this._timers = this._timers || [];
    const t = setTimeout(fn, ms);
    this._timers.push(t);
    return t;
  }

  /* The state as shown: the tap's for echo_ms after it, then HA's. */
  _isOn(b) {
    if (b.local !== null && Date.now() < b.localUntil) return b.local;
    b.local = null;
    const s = this._state(b.item.entity);
    return !!s && s.state === 'on';
  }

  _icon(b, on) {
    if (b.item.icon) return b.item.icon;
    const s = this._state(b.item.entity);
    if (s && s.attributes && s.attributes.icon) return s.attributes.icon;
    const pair = SWITCH_ICONS[b.item.entity.split('.')[0]] || SWITCH_ICONS.switch;
    return on ? pair[0] : pair[1];
  }

  /* turn_on / turn_off rather than toggle: with the echo, the tap says what it
     wants, and two quick taps cannot race the round-trip into the wrong state. */
  /* Missing or unavailable, the same test _render draws the tile with. Not
     isBroken(): an assumed-state switch sits at `unknown` and still works. */
  _dead(item) {
    const s = this._state(item.entity);
    return !s || s.state === 'unavailable';
  }

  _press(b) {
    if (this._dead(b.item)) return;
    if (this._config.haptics) haptic(this, 'light');
    const on = !this._isOn(b);
    b.local = on;
    b.localUntil = Date.now() + this._config.echo_ms;
    if (this._hass) {
      this._hass.callService('homeassistant', on ? 'turn_on' : 'turn_off',
        { entity_id: b.item.entity });
    }
    this._scheduleRender();
    this._later(() => this._scheduleRender(), this._config.echo_ms + 20);
  }

  _details(b) {
    if (!this._config.more_info) return;
    const item = b.item;
    const target = typeof item.detail_entity === 'string' && item.detail_entity.trim()
      ? item.detail_entity.trim() : item.entity;
    moreInfo(this, target);
  }

  _bindSwitchPress(b) {
    const el = b.el;
    const swap = typeof b.item.swap_press_actions === 'boolean'
      ? b.item.swap_press_actions : this._config.swap_press_actions === true;
    const short = () => swap ? this._details(b) : this._press(b);
    const long = () => swap ? this._press(b) : this._details(b);
    let pointer = null, timer = null, suppressClick = false;
    const clearTimer = () => { clearTimeout(timer); timer = null; };
    const cancel = () => { clearTimer(); pointer = null; suppressClick = true; };
    this._gestureCleanups = this._gestureCleanups || [];
    this._gestureCleanups.push(cancel);
    el.addEventListener('pointerdown', (e) => {
      if (pointer || e.isPrimary === false) { cancel(); return; }
      // A right-click has no click to suppress; the contextmenu after it must
      // not be mistaken for the tail of an earlier tap.
      if (e.button !== 0) { suppressClick = false; return; }
      if (this._dead(b.item)) return;
      suppressClick = false;
      pointer = {id:e.pointerId, x:e.clientX, y:e.clientY, consumed:false};
      try { el.setPointerCapture(e.pointerId); } catch (_) { /* synthetic event */ }
      timer = setTimeout(() => {
        timer = null;
        if (!pointer || pointer.consumed) return;
        pointer.consumed = true;
        suppressClick = true;
        long();
      }, 500);
    });
    el.addEventListener('pointermove', (e) => {
      if (!pointer || pointer.id !== e.pointerId) return;
      if (Math.hypot(e.clientX-pointer.x, e.clientY-pointer.y) >= 8) {
        pointer.consumed = true; suppressClick = true; clearTimer();
      }
    });
    el.addEventListener('pointerup', (e) => {
      if (!pointer || pointer.id !== e.pointerId) return;
      const consumed = pointer.consumed;
      cancel();
      if (!consumed) short();
    });
    el.addEventListener('pointercancel', cancel);
    el.addEventListener('lostpointercapture', cancel);
    el.addEventListener('click', (e) => {
      // Keyboard/assistive clicks have no pointer sequence (detail=0).
      if (e.detail !== 0 && suppressClick) { e.preventDefault(); return; }
      short();
    });
    el.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (pointer || suppressClick) return;
      suppressClick = true;
      long();
    });
  }

  _build() {
    if (this._built || !this._config) return;
    this._built = true;
    this.shadowRoot.innerHTML = `
      ${this._shell()}
        <div class="content"><div class="pad"></div></div>
      </div>
    `;
    this._card = this.shadowRoot.querySelector('.card');
    const pad = this.shadowRoot.querySelector('.pad');
    pad.style.setProperty('--ns-cols', String(this._columns));
    pad.setAttribute('data-cols', String(this._columns));

    const flag = (item, key) => (item[key] === undefined ? !!this._config[key] : !!item[key]);
    this._btns = this._items.map((item) => {
      const el = document.createElement('button');
      // without the name the icon takes its room; without both the tile is
      // the icon alone, and the lit colour is the state
      el.className = 'btn' + (flag(item, 'show_name') ? '' : ' nolabel') +
        (flag(item, 'show_state') ? '' : ' nostate');
      el.innerHTML = '<ha-icon></ha-icon><div class="bl"></div><div class="st"></div>';
      const b = {
        item, el,
        icon: el.querySelector('ha-icon'),
        label: el.querySelector('.bl'),
        state: el.querySelector('.st'),
        local: null,
        localUntil: 0,
      };
      this._bindSwitchPress(b);
      pad.appendChild(el);
      return b;
    });
  }

  _render() {
    if (!this._btns) return;
    this._btns.forEach((b) => {
      const s = this._state(b.item.entity);
      const broken = !s || s.state === 'unavailable';
      const on = !broken && this._isOn(b);
      b.el.classList.toggle('on', on);
      if (broken) b.el.setAttribute('disabled', ''); else b.el.removeAttribute('disabled');
      b.icon.setAttribute('icon', broken ? 'mdi:alert-circle-outline' : this._icon(b, on));
      b.label.textContent = b.item.name || friendly(s, b.item.entity);
      const own = on ? this._config.on_text : this._config.off_text;
      b.state.textContent = broken ? this._t('unavailable')
        : (own == null ? this._t(on ? 'on' : 'off') : own);
    });
  }
}

/* ================================================================== *
 * Alarm card - arm and disarm, with the keypad when HA wants a code
 *
 * Disarmed shows a button per mode; anything else shows Disarm. The state
 * line is the whole point: red when armed, amber while it is thinking,
 * the card itself tinted when it has gone off.
 * ================================================================== */

/* key, label (an I18N key), service, supported_features bit, icon */
const ALARM_MODES = [
  ['home', 'mode.home', 'alarm_arm_home', 1, 'mdi:shield-home'],
  ['away', 'mode.away', 'alarm_arm_away', 2, 'mdi:shield-lock'],
  ['night', 'mode.night', 'alarm_arm_night', 4, 'mdi:shield-moon'],
  ['custom_bypass', 'mode.custom_bypass', 'alarm_arm_custom_bypass', 16, 'mdi:shield-half-full'],
  ['vacation', 'mode.vacation', 'alarm_arm_vacation', 32, 'mdi:shield-airplane'],
];

/* label (an I18N key), colour (null = the card's accent), icon */
const ALARM_LOOK = {
  disarmed: ['disarmed', null, 'mdi:shield-off-outline'],
  armed_home: ['armedHome', '#f87171', 'mdi:shield-home'],
  armed_away: ['armedAway', '#f87171', 'mdi:shield-lock'],
  armed_night: ['armedNight', '#f87171', 'mdi:shield-moon'],
  armed_vacation: ['armedVacation', '#f87171', 'mdi:shield-airplane'],
  armed_custom_bypass: ['armedBypass', '#f87171', 'mdi:shield-half-full'],
  arming: ['arming', '#ffb74a', 'mdi:shield-sync'],
  pending: ['pending', '#ffb74a', 'mdi:shield-alert'],
  triggered: ['triggered', '#f87171', 'mdi:bell-ring'],
};

const ALARM_CSS = `
.al { display: flex; flex-direction: column; height: 100%; gap: 10px; pointer-events: auto; }
.al .head { flex: 1 1 auto; min-height: 0; display: flex; align-items: center; gap: 14px; cursor: pointer; }
.al .head ha-icon { --mdc-icon-size: 46px; color: var(--al-color); flex: none; }
.al .who { flex: 1; min-width: 0; }
.al .st {
  font-size: 24px; font-weight: 700; line-height: 1.15; letter-spacing: -0.01em;
  color: var(--al-color);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.al .sub {
  font-size: 14px; font-weight: 500; color: var(--ns-muted);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.al .arow { display: flex; gap: 10px; height: 60px; flex: none; }
.al .ab {
  flex: 1 1 0; min-width: 0;
  display: flex; align-items: center; justify-content: center; gap: 10px;
  padding: 0 12px; border: 0; border-radius: 16px;
  background: var(--ns-surface-2); color: var(--ns-text);
  font-family: inherit; font-size: 17px; font-weight: 600;
  cursor: pointer; -webkit-tap-highlight-color: transparent; touch-action: manipulation;
  transition: transform .1s ease-out;
}
.al .ab:active { transform: scale(.96); }
.al .ab ha-icon { --mdc-icon-size: 24px; color: var(--ns-accent); flex: none; }
.al .ab span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.al .arow[data-n="3"] .ab, .al .arow[data-n="4"] .ab, .al .arow[data-n="5"] .ab
  { font-size: 15px; gap: 6px; padding: 0 6px; }
.al .arow[data-n="3"] .ab ha-icon, .al .arow[data-n="4"] .ab ha-icon, .al .arow[data-n="5"] .ab ha-icon
  { --mdc-icon-size: 20px; }
/* gone off: the whole card says so, once, without pulsing */
.card.info.triggered { background: rgba(248,113,113,.22); }
.card.info.triggered .ab ha-icon { color: var(--ns-text); }
`;

class NsPanelAlarmCard extends NsInfoCard {
  static get cardType() { return 'nspanel-alarm-card'; }
  static get extraCss() { return ALARM_CSS; }
  static get accent() { return '#8ddba4'; }
  static get defaultOptions() {
    return { modes: ['home', 'away'], sounds: true, haptics: true, more_info: true };
  }

  static getStubConfig(hass) {
    const found = hass && hass.states
      ? Object.keys(hass.states).find((e) => e.indexOf('alarm_control_panel.') === 0)
      : null;
    return { entity: found || 'alarm_control_panel.home', height: 200 };
  }

  _teardown() {
    (this._timers || []).forEach((t) => clearTimeout(t));
    this._timers = [];
  }

  _later(fn, ms) {
    this._timers = this._timers || [];
    const t = setTimeout(fn, ms);
    this._timers.push(t);
    return t;
  }

  /* The config's list, in its order, minus what the entity says it cannot
     do. No supported_features at all: take the config's word for it. */
  _modes() {
    const s = this._stateObj;
    const a = (s && s.attributes) || {};
    const sup = typeof a.supported_features === 'number' ? a.supported_features : null;
    const cfg = this._config.modes;
    const wanted = Array.isArray(cfg) && cfg.length ? cfg : ['home', 'away'];
    return wanted
      .map((k) => ALARM_MODES.find((m) => m[0] === String(k)))
      .filter((m) => m && (sup === null || (sup & m[3]) !== 0));
  }

  /* Never without a code_format; always to disarm; to arm only when
     code_arm_required, which defaults to true. */
  _needsCode(arming) {
    const a = (this._stateObj && this._stateObj.attributes) || {};
    if (!a.code_format) return false;
    if (!arming) return true;
    return a.code_arm_required === undefined ? true : !!a.code_arm_required;
  }

  _act(service, label, arming) {
    if (this._config.haptics) haptic(this, 'light');
    if (!this._needsCode(arming)) { this._send(service, null); return; }
    const a = (this._stateObj && this._stateObj.attributes) || {};
    keypad().open({
      title: label,
      lang: this._lang,
      accent: this._accent(),
      text: a.code_format === 'text',
      onSubmit: (code) => this._send(service, code),
    });
  }

  /* Resolves to whether HA accepted it. hass.callService rejects on a
     refused code; a mock that returns nothing counts as accepted.
     The label is optimistic from the tap: HA sends the state_changed
     before it answers the call, so a label set on the answer would outlive
     the state. The state clears it, a refusal clears it, and so does twice
     echo_ms without either. */
  _send(service, code) {
    if (!this._hass) return Promise.resolve(false);
    const data = { entity_id: this._config.entity };
    if (code !== null && code !== undefined) data.code = code;
    // a key, not the words, so a language change in between still reads right
    this._pendingLabel = service === 'alarm_disarm' ? 'disarming' : 'arming';
    this._scheduleRender();
    this._later(() => { this._pendingLabel = null; this._scheduleRender(); },
      2 * (this._config.echo_ms || 1500));
    const refused = () => { this._pendingLabel = null; this._scheduleRender(); return false; };
    let p;
    try { p = this._hass.callService('alarm_control_panel', service, data); }
    catch (e) { return Promise.resolve(refused()); }
    if (!p || typeof p.then !== 'function') return Promise.resolve(true);
    return p.then(() => true, refused);
  }

  _build() {
    if (this._built || !this._config) return;
    this._built = true;
    this.shadowRoot.innerHTML = `
      ${this._shell()}
        <div class="content"><div class="al">
          <div class="head">
            <ha-icon></ha-icon>
            <div class="who"><div class="st"></div><div class="sub"></div></div>
          </div>
          <div class="arow"></div>
        </div></div>
      </div>
    `;
    this._card = this.shadowRoot.querySelector('.card');
    this._icon = this.shadowRoot.querySelector('.head ha-icon');
    this._st = this.shadowRoot.querySelector('.st');
    this._sub = this.shadowRoot.querySelector('.sub');
    this._row = this.shadowRoot.querySelector('.arow');
    this._rowKey = null;
    this._lastState = null;
    this._bindMoreInfo(this.shadowRoot.querySelector('.head'));
  }

  /* The button row is rebuilt only when what it should hold changes -
     disarmed vs not, and which modes - so a state tick never touches it. */
  _buttons(disarmed, modes, broken) {
    // the language is part of what the row holds: its buttons carry words
    const key = (broken ? 'none'
      : (disarmed ? 'arm:' + modes.map((m) => m[0]).join(',') : 'disarm')) + '|' + this._lang;
    if (key === this._rowKey) return;
    this._rowKey = key;
    this._row.innerHTML = '';
    if (broken) { this._row.removeAttribute('data-n'); return; }
    const items = disarmed
      ? modes.map((m) => ({ icon: m[4], label: this._t(m[1]), service: m[2], arming: true,
        title: this._t('armIn', this._t(m[1])) }))
      : [{ icon: 'mdi:shield-off-outline', label: this._t('disarm'), service: 'alarm_disarm',
        arming: false, title: this._t('disarm') }];
    this._row.setAttribute('data-n', String(items.length));
    items.forEach((it) => {
      const b = document.createElement('button');
      b.className = 'ab';
      b.innerHTML = `<ha-icon icon="${it.icon}"></ha-icon><span>${it.label}</span>`;
      b.addEventListener('click', () => this._act(it.service, it.title, it.arming));
      this._row.appendChild(b);
    });
  }

  _render() {
    if (!this._card) return;
    const s = this._stateObj;
    const broken = !s || s.state === 'unavailable' || s.state === 'unknown';
    const look = (!broken && ALARM_LOOK[s.state]) || ['unavailable', '#98a1b0', 'mdi:alert-circle-outline'];
    const color = look[1] || this._accent();
    if (s && s.state !== this._lastState) { this._lastState = s.state; this._pendingLabel = null; }

    this._card.style.setProperty('--al-color', color);
    this._card.classList.toggle('triggered', !broken && s.state === 'triggered');
    this._card.classList.toggle('broken', broken);
    // `icon` is the resting (disarmed) icon; the armed and alarm states keep their own
    this._icon.setAttribute('icon', (!broken && s.state === 'disarmed' && this._config.icon) || look[2]);
    this._st.textContent = this._t(this._pendingLabel || look[0]);
    const by = s && s.attributes && s.attributes.changed_by;
    this._sub.textContent = this._title() + (by ? ' \u00b7 ' + this._t('changedBy', by) : '');
    this._buttons(!broken && s.state === 'disarmed', this._modes(), broken);
  }
}

/* ---- the keypad: masked dots, 3x4 keys, one confirm ---- */

const KEYPAD_CSS = `
:host {
  position: fixed; inset: 0; z-index: 10000; overflow: hidden; display: block;
  font-family: Roboto, system-ui, -apple-system, "Segoe UI", sans-serif;
  color: #f2f4f7; --ns-accent: #8ddba4;
}
* { box-sizing: border-box; }
.scrim { position: absolute; inset: 0; background: #0b0d10; opacity: 0; transition: opacity .16s linear; }
.scrim.in { opacity: .92; }
.wrap {
  position: absolute; inset: 0; display: flex; flex-direction: column; padding: 16px; gap: 12px;
  opacity: 0; transform: translate3d(0, 12px, 0);
  transition: opacity .18s linear, transform .18s cubic-bezier(.22,.61,.36,1);
}
.wrap.in { opacity: 1; transform: none; }
.head { display: flex; align-items: center; gap: 12px; flex: none; }
.title { font-size: 22px; font-weight: 700; letter-spacing: -0.01em; overflow: hidden;
  text-overflow: ellipsis; white-space: nowrap; }
.hint { font-size: 15px; color: #98a1b0; font-weight: 500; }
.hint.wrong { color: #f87171; }
.x {
  width: 56px; height: 56px; flex: none; border: 0; border-radius: 16px;
  background: rgba(255,255,255,.10); color: #fff; font-size: 24px; line-height: 1;
  cursor: pointer; touch-action: manipulation; -webkit-tap-highlight-color: transparent;
}
.dots { height: 28px; display: flex; justify-content: center; align-items: center; gap: 12px; flex: none; }
.dot { width: 14px; height: 14px; border-radius: 50%; background: rgba(255,255,255,.18); }
.dot.on { background: var(--ns-accent); }
.dots.wrong .dot.on { background: #f87171; }
.keys { flex: 1; display: grid; grid-template-columns: repeat(3, 1fr); grid-auto-rows: 1fr; gap: 10px; min-height: 0; }
.k {
  border: 0; border-radius: 16px; background: rgba(255,255,255,.10); color: #f2f4f7;
  font-family: inherit; font-size: 26px; font-weight: 600; font-variant-numeric: tabular-nums;
  cursor: pointer; touch-action: manipulation; -webkit-tap-highlight-color: transparent;
}
.k.m { background: rgba(255,255,255,.06); color: #98a1b0; }
.k:active { transform: scale(.96); }
input.t {
  display: none; width: 100%; height: 56px; border: 0; border-radius: 14px; padding: 0 16px;
  background: rgba(255,255,255,.08); color: #f2f4f7; font-size: 22px; letter-spacing: 4px; outline: none;
}
.text input.t { display: block; }
.text .dots, .text .keys { display: none; }
.ok {
  height: 58px; flex: none; border: 0; border-radius: 16px;
  background: var(--ns-accent); color: #0b0d10; font-family: inherit; font-size: 18px; font-weight: 700;
  cursor: pointer; touch-action: manipulation; -webkit-tap-highlight-color: transparent;
}
.ok[disabled] { opacity: .35; }
`;

class NsKeypad extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this.shadowRoot.innerHTML = `
      <style>${KEYPAD_CSS}</style>
      <div class="scrim"></div>
      <div class="wrap">
        <div class="head">
          <div style="flex:1;min-width:0"><div class="title"></div><div class="hint"></div></div>
          <button class="x" aria-label="Close">&#10005;</button>
        </div>
        <input class="t" type="password" inputmode="text" autocomplete="off">
        <div class="dots"></div>
        <div class="keys"></div>
        <button class="ok"></button>
      </div>
    `;
    const q = (sel) => this.shadowRoot.querySelector(sel);
    this._scrim = q('.scrim'); this._wrap = q('.wrap'); this._title = q('.title');
    this._hint = q('.hint'); this._dots = q('.dots'); this._keys = q('.keys');
    this._ok = q('.ok'); this._input = q('.t');
    this._code = '';
    this._busy = false;
    q('.x').addEventListener('click', () => this.close());
    this._scrim.addEventListener('click', () => this.close());
    ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', '<'].forEach((k) => {
      const b = document.createElement('button');
      b.className = 'k' + (k === 'C' || k === '<' ? ' m' : '');
      b.textContent = k === '<' ? '\u232b' : k;
      b.addEventListener('click', () => this._tap(k));
      this._keys.appendChild(b);
    });
    this._input.addEventListener('input', () => this._draw());
    this._input.addEventListener('keydown', (e) => { if (e.key === 'Enter') this._submit(); });
    this._ok.addEventListener('click', () => this._submit());
  }

  /* opts: {title, hint, lang, accent, text, onSubmit(code) -> Promise<bool>} */
  open(opts) {
    // a singleton, like the sheet: the card opening it says the language
    const lang = (opts && opts.lang) || 'en';
    this._opts = Object.assign({ hint: tr(lang, 'enterCode'), accent: '#8ddba4', text: false },
      opts, { lang });
    this.style.setProperty('--ns-accent', cssColor(this._opts.accent));
    this.shadowRoot.querySelector('.x').setAttribute('aria-label', tr(lang, 'close'));
    this._title.textContent = this._opts.title || '';
    this._ok.textContent = this._opts.title || tr(lang, 'ok');
    this._wrap.classList.toggle('text', !!this._opts.text);
    this._code = '';
    this._input.value = '';
    this._busy = false;
    this._setHint(false);
    this._draw();
    const host = (window.NsPanelCards && window.NsPanelCards.sheetHost) || document.body;
    if (this.parentNode !== host) {
      this.style.position = host === document.body ? 'fixed' : 'absolute';
      host.appendChild(this);
    }
    requestAnimationFrame(() => {
      this._scrim.classList.add('in');
      this._wrap.classList.add('in');
      if (this._opts.text) this._input.focus();
    });
  }

  close() {
    this._scrim.classList.remove('in');
    this._wrap.classList.remove('in');
    setTimeout(() => { if (this.parentNode) this.parentNode.removeChild(this); }, 200);
  }

  get _entered() { return this._opts && this._opts.text ? this._input.value : this._code; }

  _setHint(wrong) {
    this._hint.textContent = wrong ? tr(this._opts.lang, 'wrongCode') : this._opts.hint;
    this._hint.classList.toggle('wrong', wrong);
    this._dots.classList.toggle('wrong', wrong);
  }

  _tap(k) {
    haptic(this, 'light');
    this._setHint(false);
    if (k === 'C') this._code = '';
    else if (k === '<') this._code = this._code.slice(0, -1);
    else if (this._code.length < 12) this._code += k;
    this._draw();
  }

  _draw() {
    const n = Math.max(4, this._code.length);
    while (this._dots.children.length < n) {
      const d = document.createElement('div'); d.className = 'dot'; this._dots.appendChild(d);
    }
    while (this._dots.children.length > n) this._dots.removeChild(this._dots.lastChild);
    Array.prototype.forEach.call(this._dots.children, (d, i) => d.classList.toggle('on', i < this._code.length));
    const ready = this._entered.length > 0 && !this._busy;
    if (ready) this._ok.removeAttribute('disabled'); else this._ok.setAttribute('disabled', '');
  }

  _submit() {
    const code = this._entered;
    if (!code || this._busy) return;
    haptic(this, 'medium');
    this._busy = true;
    this._ok.textContent = '\u2026';
    this._draw();
    Promise.resolve(this._opts.onSubmit(code)).then((ok) => {
      this._busy = false;
      this._ok.textContent = this._opts.title || tr(this._opts.lang, 'ok');
      if (ok) { this.close(); return; }
      this._code = '';
      this._input.value = '';
      this._setHint(true);
      this._draw();
      setTimeout(() => { if (this.parentNode) this._setHint(false); }, 2000);
    });
  }
}
customElements.define('ns-keypad', NsKeypad);

let _keypad = null;
function keypad() {
  if (!_keypad) _keypad = document.createElement('ns-keypad');
  return _keypad;
}

/* ================================================================== *
 * Status card - is the house alright?
 *
 * Quiet when everything is normal, loud when it is not. With only_problems
 * the usual state of this card is an empty one, which is the fastest thing
 * on the panel to read.
 * ================================================================== */

/* What counts as "not normal", by domain. Anything not listed here is never a
   problem unless the card config says so with problem_when. */
const PROBLEM_WHEN = {
  lock: ['unlocked', 'open', 'opening', 'jammed'],
  cover: ['open', 'opening'],
  binary_sensor: ['on'],
  input_boolean: ['on'],
  switch: ['on'],
  person: ['not_home'],
  device_tracker: ['not_home'],
};

class NsPanelStatusCard extends NsInfoCard {
  static get cardType() { return 'nspanel-status-card'; }
  static get requiresEntity() { return false; }
  static get accent() { return '#f0a03c'; }
  static get defaultOptions() {
    // all_clear null: "All clear" in the user's language
    return { entities: [], only_problems: false, columns: 2, all_clear: null };
  }

  /* 1, 2 or 3 across. More than 3 on a Pro 86's 480px page is a list of things
     you cannot read, let alone hit. A Pro 120 has the width to carry more, but
     the hitboxes are the point, not the pixels, so the ceiling stays. */
  get _columns() {
    return clamp(Math.round(this._config.columns) || 2, 1, 3);
  }

  static getStubConfig(hass) {
    const found = hass && hass.states
      ? Object.keys(hass.states).filter((e) => e.indexOf('binary_sensor.') === 0).slice(0, 4)
      : [];
    return { entities: found.length ? found : ['binary_sensor.example'], height: 200 };
  }

  setConfig(config) {
    super.setConfig(config);
    if (!this._items.length) {
      throw new Error(`${this.constructor.cardType}: "entities" needs at least one entity`);
    }
  }

  get _items() {
    const list = Array.isArray(this._config.entities) ? this._config.entities : [];
    return list
      .map((it) => (typeof it === 'string' ? { entity: it } : it))
      .filter((it) => it && it.entity);
  }

  _entityIds() { return this._items.map((i) => i.entity); }

  _isProblem(item, s) {
    if (!s) return true;                    // a missing entity is itself a problem
    if (s.state === 'unavailable' || s.state === 'unknown') return true;
    if (Array.isArray(item.problem_when)) return item.problem_when.indexOf(s.state) !== -1;
    const list = PROBLEM_WHEN[item.entity.split('.')[0]];
    return list ? list.indexOf(s.state) !== -1 : false;
  }

  _stateLabel(item, s) {
    const t = (key) => this._t(key);
    if (!s) return t('missing');
    if (s.state === 'unavailable') return t('unavailable');
    if (s.state === 'unknown') return t('unknown');
    if (item.entity.split('.')[0] === 'binary_sensor') {
      const c = deviceClass(s);
      const on = s.state === 'on';
      if (c === 'door' || c === 'window' || c === 'garage_door' || c === 'opening') {
        return t(on ? 'open' : 'closed');
      }
      if (c === 'motion' || c === 'occupancy') return t(on ? 'detected' : 'clear');
      if (c === 'moisture') return t(on ? 'wet' : 'dry');
      if (c === 'problem') return t(on ? 'problem' : 'ok');
      return t(on ? 'on' : 'off');
    }
    // A reading, for an entity that asks to be shown as one.
    const n = numeric(s);
    const asked = (v) => v !== null && v !== undefined;
    if (n !== null && (asked(item.decimals) || asked(item.unit))) {
      const unit = asked(item.unit) ? String(item.unit) : unitOf(s);
      return fmt(n, item.decimals) + (unit ? ` ${unit}` : '');
    }
    // HA's common ids in words; anything else de-slugged, as it always was
    return stateWord(this._lang, s.state) ||
      s.state.charAt(0).toUpperCase() + s.state.slice(1).replace(/_/g, ' ');
  }

  _build() {
    if (this._built || !this._config) return;
    this._built = true;
    this.shadowRoot.innerHTML = `
      ${this._shell()}
        <div class="content">
          <div class="grid"></div>
          <div class="clear" hidden>
            <ha-icon icon="mdi:check-circle-outline"></ha-icon>
            <div></div>
          </div>
        </div>
      </div>
    `;
    this._card = this.shadowRoot.querySelector('.card');
    this._grid = this.shadowRoot.querySelector('.grid');
    this._grid.style.setProperty('--ns-cols', String(this._columns));
    this._grid.setAttribute('data-cols', String(this._columns));
    this._clear = this.shadowRoot.querySelector('.clear');
    this._clearText = this._clear.querySelector('div');

    // Every tile is built once and hidden when not shown. Rebuilding the grid
    // on each state change would be the one expensive thing this card could do.
    this._tiles = this._items.map((item) => {
      const el = document.createElement('button');
      el.className = 'tile';
      el.innerHTML = '<ha-icon></ha-icon><div class="tt">' +
        '<div class="tn"></div><div class="ts"></div></div>';
      el.addEventListener('click', () => {
        if (this._config.more_info) moreInfo(this, item.entity);
      });
      this._grid.appendChild(el);
      return {
        item,
        el,
        icon: el.querySelector('ha-icon'),
        name: el.querySelector('.tn'),
        sub: el.querySelector('.ts'),
      };
    });
  }

  /* Colours of its own, to tell a leak from a window left open. They only show
     while the tile is a problem or its severity matches: a normal tile stays
     quiet. */
  _colourTile(t, color, background) {
    const key = `${color || ''}|${background || ''}`;
    if (t.colours === key) return;
    t.colours = key;
    const own = color ? cssColor(color) : null;
    const dim = background ? cssColor(background) : (own ? tintStops(own).weak : null);
    const set = (name, value) => {
      if (value) t.el.style.setProperty(name, value);
      else t.el.style.removeProperty(name);
    };
    set('--ns-accent', own);
    set('--ns-accent-dim', dim);
    t.el.classList.toggle('own', !!own);
  }

  _render() {
    if (!this._tiles) return;
    let problems = 0;
    this._tiles.forEach((t) => {
      const s = this._state(t.item.entity);
      const bad = this._isProblem(t.item, s);
      if (bad) problems++;
      const hidden = this._config.only_problems && !bad;
      t.el.hidden = hidden;
      if (hidden) return;
      // Severity only colours: it says what a reading means, not that it is
      // wrong, so it does not count as a problem.
      const sev = severityMatch(t.item.severity, numeric(s));
      this._colourTile(t,
        (sev && (sev.color || sev.colour)) || t.item.color,
        sev ? sev.background : t.item.background);
      t.el.classList.toggle('alert', bad || !!sev);
      t.icon.setAttribute('icon',
        t.item.icon || (s && s.attributes.icon) || classIcon(s, t.item.entity));
      t.name.textContent = t.item.name || friendly(s, t.item.entity);
      t.sub.textContent = this._stateLabel(t.item, s);
    });
    const showClear = this._config.only_problems && problems === 0;
    const allClear = this._config.all_clear;
    setText(this._clearText, allClear == null ? this._t('allClear') : String(allClear));
    this._clear.hidden = !showClear;
    this._grid.hidden = showClear;
  }
}

/* ================================================================== *
 * Climate card - the setpoint under the same thumb as everything else
 *
 * A control card, so it is an NsBaseCard: drag sets the target temperature
 * across the thermostat's own min/max, and the long-press sheet carries the
 * HVAC modes. Tap opens more-info rather than toggling - switching a heating
 * system off by brushing past the panel is a bad afternoon.
 * ================================================================== */

const HVAC_ICONS = {
  off: 'mdi:power',
  heat: 'mdi:fire',
  cool: 'mdi:snowflake',
  heat_cool: 'mdi:sun-snowflake-variant',
  auto: 'mdi:thermostat-auto',
  dry: 'mdi:water-percent',
  fan_only: 'mdi:fan',
};

/* The modes the sheet offers, each as its I18N key. */
const HVAC_LABELS = {
  off: 'off',
  heat: 'hvac.heat',
  cool: 'hvac.cool',
  heat_cool: 'hvac.heat_cool',
  auto: 'hvac.auto',
  dry: 'hvac.dry',
  fan_only: 'hvac.fan_only',
};

class NsPanelClimateCard extends NsBaseCard {
  static get cardType() { return 'nspanel-climate-card'; }
  static get domain() { return 'climate'; }
  static get accent() { return '#ff8a65'; }
  /* step in degrees, not percent - the base default of 5 would be absurd here.
     more_info because this card's tap opens the dialog instead of toggling. */
  static get defaultOptions() {
    return { step: 0.5, more_info: true, min: null, max: null };
  }
  static get defaultPresets() {
    return [
      { name: 'Eco', i18n: 'climateEco', temperature: 17 },
      { name: 'Day', i18n: 'climateDay', temperature: 20.5 },
      { name: 'Warm', i18n: 'climateWarm', temperature: 22 },
    ];
  }

  static getStubConfig(hass) {
    const found = hass && hass.states
      ? Object.keys(hass.states).find((e) => e.indexOf('climate.') === 0)
      : null;
    return { entity: found || 'climate.example', height: 220 };
  }

  /* The thermostat's own limits unless the config narrows them, which is worth
     doing: 7-35 makes every drag a wild one. */
  _range() {
    const s = this._stateObj;
    const a = (s && s.attributes) || {};
    const min = typeof this._config.min === 'number' ? this._config.min
      : (typeof a.min_temp === 'number' ? a.min_temp : 7);
    const max = typeof this._config.max === 'number' ? this._config.max
      : (typeof a.max_temp === 'number' ? a.max_temp : 35);
    return { min, max: max > min ? max : min + 1 };
  }

  _target() {
    const s = this._stateObj;
    const a = (s && s.attributes) || {};
    if (typeof a.temperature === 'number') return a.temperature;
    // A heat_cool thermostat has no single target; the midpoint is the honest
    // thing to drag, and the sheet shows the real state text.
    if (typeof a.target_temp_low === 'number' && typeof a.target_temp_high === 'number') {
      return (a.target_temp_low + a.target_temp_high) / 2;
    }
    return this._range().min;
  }

  _entityValue() {
    const r = this._range();
    return clamp((this._target() - r.min) / (r.max - r.min), 0, 1);
  }

  /* Back from 0..1 to degrees, rounded to the configured step so the panel
     never sends 20.4999 to a thermostat that shows whole halves. */
  _degrees(v) {
    const r = this._range();
    const step = this._config.step || 0.5;
    const raw = r.min + v * (r.max - r.min);
    return clamp(Math.round(raw / step) * step, r.min, r.max);
  }

  _hvacModes() {
    const s = this._stateObj;
    const modes = (s && s.attributes && s.attributes.hvac_modes) || [];
    return modes.filter((m) => HVAC_LABELS[m]);
  }

  _build() {
    if (this._built || !this._config) return;
    this._built = true;
    const cfg = this._config;
    const tint = tintStops(this._accent());
    this.shadowRoot.innerHTML = `
      <style>${BASE_CSS}</style>
      <div class="card" style="--ns-height:${cfg.height}px;--ns-accent:${this._accent()};
        --ns-fill-strong:${tint.strong};--ns-fill-weak:${tint.weak}">
        <div class="fillwrap"><div class="fill"></div></div>
        <div class="badge" hidden>Offline</div>
        <div class="content">
          <div class="row">
            <div class="icon"><ha-icon></ha-icon></div>
            <div class="value">0<small>&deg;</small></div>
          </div>
          <div>
            <div class="name"></div>
            <div class="sub"></div>
            <div class="presets"></div>
          </div>
        </div>
      </div>
    `;
    this._card = this.shadowRoot.querySelector('.card');
    this._elIcon = this.shadowRoot.querySelector('.icon ha-icon');
    this._elValue = this.shadowRoot.querySelector('.value');
    this._elName = this.shadowRoot.querySelector('.name');
    this._elSub = this.shadowRoot.querySelector('.sub');
    this._elBadge = this.shadowRoot.querySelector('.badge');
    this._elPresets = this.shadowRoot.querySelector('.presets');

    if (cfg.show_presets && cfg.presets.length) {
      cfg.presets.slice(0, 4).forEach((p) => {
        const b = document.createElement('button');
        b.className = 'chip';
        b.textContent = this._presetLabel(p, '');
        b.addEventListener('click', (e) => { e.stopPropagation(); this._applyPreset(p); });
        this._elPresets.appendChild(b);
      });
    } else {
      this._elPresets.hidden = true;
    }

    this._bindGestures(this._card);
  }

  _applyPreset(p) {
    this._haptic('light');
    if (p.hvac_mode) this._call('climate', 'set_hvac_mode', { hvac_mode: p.hvac_mode });
    if (p.preset_mode) this._call('climate', 'set_preset_mode', { preset_mode: p.preset_mode });
    if (typeof p.temperature === 'number') {
      this._call('climate', 'set_temperature', { temperature: p.temperature });
      const r = this._range();
      this._local = clamp((p.temperature - r.min) / (r.max - r.min), 0, 1);
      this._localUntil = Date.now() + this._config.echo_ms;
      this._scheduleRender();
    }
  }

  _onTap() {
    if (this._config.more_info === false) return;
    moreInfo(this, this._config.entity);
  }

  _commit(v) {
    this._call('climate', 'set_temperature', { temperature: this._degrees(v) });
  }

  _openSheet() {
    const s = this._stateObj;
    const acts = this._hvacModes().map((m) => ({
      label: this._t(HVAC_LABELS[m]),
      icon: HVAC_ICONS[m],
      primary: s && s.state === m,
      run: () => this._call('climate', 'set_hvac_mode', { hvac_mode: m }),
    })).slice(0, 4);

    sheet().open({
      title: this._title(),
      state: this._stateText(s),
      value: this._displayValue(),
      accent: this._accent(),
      lang: this._lang,
      step: (this._config.step / (this._range().max - this._range().min)) * 100,
      format: (v) => `${fmt(this._degrees(v), 1)}°`,
      actions: acts,
      onInput: (v) => {
        this._local = v;
        this._localUntil = Date.now() + this._config.echo_ms;
        this._scheduleRender();
      },
      onCommit: (v) => this._commit(v),
    });
  }

  _stateText(s) {
    if (!s) return '';
    const a = s.attributes || {};
    const now = typeof a.current_temperature === 'number'
      ? this._t('climateNow', fmt(a.current_temperature, 1)) : '';
    const act = a.hvac_action;
    const action = act
      ? (I18N.en['action.' + act] ? this._t('action.' + act)
        : stateWord(this._lang, act) || act.charAt(0).toUpperCase() + act.slice(1))
      : (HVAC_LABELS[s.state] ? this._t(HVAC_LABELS[s.state]) : s.state);
    return now ? `${now} · ${action}` : action;
  }

  _render() {
    if (!this._card) return;
    const cfg = this._config;
    const s = this._stateObj;
    const broken = isBroken(s);
    const off = !s || s.state === 'off';
    const v = this._displayValue();
    const target = this._degrees(v);

    this._card.classList.toggle('unavailable', broken);
    this._card.classList.toggle('on', !off && !broken);
    this._elBadge.hidden = !broken;

    this._card.style.setProperty('--ns-fill', String(broken ? 0 : v));
    this._card.style.setProperty('--ns-fill-opacity', off || broken ? '0' : '1');

    this._elIcon.setAttribute('icon', cfg.icon || (s && s.attributes.icon) ||
      HVAC_ICONS[s ? s.state : 'off'] || 'mdi:thermostat');
    this._elName.textContent = this._title();

    const stamp = `${target}|${off}|${broken}|${this._lang}`;
    if (this._shown !== stamp) {
      this._shown = stamp;
      this._elValue.innerHTML = broken || off ? '' : `${fmt(target, 1)}<small>&deg;</small>`;
      this._elSub.textContent = broken ? this._t('unavailable') : this._stateText(s);
    }
    setText(this._elBadge, this._t('offline'));
    this._labelChips(() => '');
  }
}

/* ================================================================== *
 * Media card
 *
 * A control card, because the gesture that matters on a media player is
 * volume and that is exactly what NsBaseCard's drag does: drag anywhere for
 * volume, tap for play/pause, long-press for the sheet. Transport buttons sit
 * on the face with the same 56px hitboxes as the preset chips.
 *
 * Album art is the one thing in this bundle that decodes a bitmap, so it is
 * kept to a fixed 76px box and - this is the part that matters on a PX30 -
 * the src is only assigned when the URL actually changes. Assigning the same
 * src on every render makes the browser re-decode, and a render happens on
 * every volume tick.
 * ================================================================== */

/* media_player supported_features */
const MP_PAUSE = 1;
const MP_VOLUME_SET = 4;
const MP_PREV = 16;
const MP_NEXT = 32;
const MP_TURN_OFF = 256;
const MP_STOP = 4096;
const MP_PLAY = 16384;

const MEDIA_CSS = `
.art {
  width: 76px;
  height: 76px;
  border-radius: 14px;
  overflow: hidden;
  flex: none;
  background: rgba(255,255,255,.10);
}
.art img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.chip ha-icon { --mdc-icon-size: 26px; }
.chip[disabled] { opacity: .35; }
/* The other cards let the fill tint show through their chips, because their
   fill sits below the row. Volume puts the boundary at an arbitrary height,
   and a translucent button cut in half by it reads as a rendering fault - so
   these are opaque. The second selector matches BASE_CSS's specificity for
   the off state and wins on order. */
.chip, .card:not(.on) .chip { background: var(--ns-surface-2); }
`;

class NsPanelMediaCard extends NsBaseCard {
  static get cardType() { return 'nspanel-media-card'; }
  static get domain() { return 'media_player'; }
  static get accent() { return '#a78bfa'; }
  static get defaultOptions() {
    return { show_art: true, show_transport: true, more_info: false, tap: null };
  }

  static getStubConfig(hass) {
    const found = hass && hass.states
      ? Object.keys(hass.states).find((e) => e.indexOf('media_player.') === 0)
      : null;
    return { entity: found || 'media_player.example', height: 220 };
  }

  /* Favourites rather than levels: a preset takes `source`, or a
     media_content_id/type pair, or a volume. None by default - the transport
     row is what most panels want, and both rows need a 300px card. */
  static get defaultPresets() { return []; }

  _supports(bit) {
    const s = this._stateObj;
    const f = s && s.attributes ? (s.attributes.supported_features || 0) : 0;
    return (f & bit) !== 0;
  }

  _playing() {
    const s = this._stateObj;
    return !!s && s.state === 'playing';
  }

  _idle() {
    const s = this._stateObj;
    return !s || s.state === 'off' || s.state === 'idle' || s.state === 'standby';
  }

  _entityValue() {
    const s = this._stateObj;
    const v = s && s.attributes ? s.attributes.volume_level : null;
    return typeof v === 'number' ? clamp(v, 0, 1) : 0;
  }

  _commit(v) {
    // Without VOLUME_SET there is nothing to commit to; the drag still moves
    // the fill under the finger, it just does not go anywhere.
    if (!this._supports(MP_VOLUME_SET)) return;
    this._call('media_player', 'volume_set', { volume_level: Math.round(v * 100) / 100 });
  }

  /* `tap` says what a tap does; without it `more_info: true` keeps the meaning
     it always had. `long_press` takes the same words. */
  _runAction(action) {
    if (action === 'more_info') moreInfo(this, this._config.entity);
    else if (action === 'play_pause') this._call('media_player', 'media_play_pause');
    else if (action === 'sheet') this._openSheet();
  }

  _onTap() {
    this._runAction(this._config.tap || (this._config.more_info ? 'more_info' : 'play_pause'));
  }

  _longPress() { this._runAction(this._config.long_press); }

  _applyPreset(p) {
    this._haptic('light');
    if (p.source) this._call('media_player', 'select_source', { source: p.source });
    if (p.media_content_id) {
      this._call('media_player', 'play_media', {
        media_content_id: p.media_content_id,
        media_content_type: p.media_content_type || 'music',
      });
    }
    if (typeof p.volume_pct === 'number') {
      const v = clamp(p.volume_pct / 100, 0, 1);
      this._call('media_player', 'volume_set', { volume_level: v });
      this._local = v;
      this._localUntil = Date.now() + this._config.echo_ms;
      this._scheduleRender();
    }
  }

  /* What the card says it is playing. media_title if there is one, otherwise
     the device, so the card never reads as blank. */
  _lines() {
    const s = this._stateObj;
    const a = (s && s.attributes) || {};
    const device = this._title();
    if (isBroken(s)) return { top: device, sub: this._t('unavailable') };
    if (this._idle()) {
      return { top: device, sub: this._t(s && s.state === 'off' ? 'off' : 'mediaNothing') };
    }
    const top = a.media_title || device;
    const sub = a.media_artist || a.media_series_title || a.media_channel ||
      a.media_album_name ||
      (a.media_title ? device : this._t(s.state === 'paused' ? 'mediaPaused' : 'mediaPlaying'));
    return { top, sub: s.state === 'paused' ? this._t('mediaPausedLine', sub) : sub };
  }

  _defaultIcon() {
    const s = this._stateObj;
    const cls = s && s.attributes ? s.attributes.device_class : null;
    if (cls === 'tv') return 'mdi:television';
    if (cls === 'receiver') return 'mdi:speaker';
    return 'mdi:music';
  }

  _build() {
    if (this._built || !this._config) return;
    this._built = true;
    const cfg = this._config;
    const tint = tintStops(this._accent());
    this.shadowRoot.innerHTML = `
      <style>${BASE_CSS}${MEDIA_CSS}</style>
      <div class="card" style="--ns-height:${cfg.height}px;--ns-accent:${this._accent()};
        --ns-fill-strong:${tint.strong};--ns-fill-weak:${tint.weak}">
        <div class="fillwrap"><div class="fill"></div></div>
        <div class="badge" hidden>Offline</div>
        <div class="content">
          <div class="row">
            <div class="art" hidden><img alt=""></div>
            <div class="icon"><ha-icon></ha-icon></div>
            <div class="value"></div>
          </div>
          <div>
            <div class="name"></div>
            <div class="sub"></div>
            <div class="presets transport" hidden></div>
            <div class="presets favourites" hidden></div>
          </div>
        </div>
      </div>
    `;
    this._card = this.shadowRoot.querySelector('.card');
    this._elArt = this.shadowRoot.querySelector('.art');
    this._elImg = this.shadowRoot.querySelector('.art img');
    this._elIconBox = this.shadowRoot.querySelector('.icon');
    this._elIcon = this.shadowRoot.querySelector('.icon ha-icon');
    this._elValue = this.shadowRoot.querySelector('.value');
    this._elName = this.shadowRoot.querySelector('.name');
    this._elSub = this.shadowRoot.querySelector('.sub');
    this._elBadge = this.shadowRoot.querySelector('.badge');
    this._elTransport = this.shadowRoot.querySelector('.transport');
    this._elFavourites = this.shadowRoot.querySelector('.favourites');

    if (cfg.show_transport) {
      this._elTransport.hidden = false;
      this._buttons = [
        { key: 'prev', icon: 'mdi:skip-previous', bit: MP_PREV,
          run: () => this._call('media_player', 'media_previous_track') },
        { key: 'play', icon: 'mdi:play', bit: MP_PLAY | MP_PAUSE,
          run: () => this._call('media_player', 'media_play_pause') },
        { key: 'next', icon: 'mdi:skip-next', bit: MP_NEXT,
          run: () => this._call('media_player', 'media_next_track') },
      ].map((b) => {
        const el = document.createElement('button');
        el.className = 'chip';
        el.innerHTML = `<ha-icon icon="${b.icon}"></ha-icon>`;
        el.addEventListener('click', (e) => {
          e.stopPropagation();
          if (el.hasAttribute('disabled')) return;
          this._haptic('light');
          b.run();
        });
        this._elTransport.appendChild(el);
        return { def: b, el, icon: el.querySelector('ha-icon') };
      });
    }

    if (cfg.show_presets && cfg.presets.length) {
      this._elFavourites.hidden = false;
      cfg.presets.slice(0, 4).forEach((p) => {
        const b = document.createElement('button');
        b.className = 'chip';
        b.textContent = p.name;
        b.addEventListener('click', (e) => { e.stopPropagation(); this._applyPreset(p); });
        this._elFavourites.appendChild(b);
      });
    }

    this._bindGestures(this._card);
  }

  _openSheet() {
    const s = this._stateObj;
    const acts = [];
    if (this._supports(MP_PREV)) {
      acts.push({ label: this._t('mediaPrevious'), icon: 'mdi:skip-previous',
        close: false, run: () => this._call('media_player', 'media_previous_track') });
    }
    acts.push({
      label: this._t(this._playing() ? 'mediaPause' : 'mediaPlay'),
      icon: this._playing() ? 'mdi:pause' : 'mdi:play',
      primary: true,
      close: false,
      run: () => this._call('media_player', 'media_play_pause'),
    });
    if (this._supports(MP_NEXT)) {
      acts.push({ label: this._t('mediaNext'), icon: 'mdi:skip-next',
        close: false, run: () => this._call('media_player', 'media_next_track') });
    }
    if (this._supports(MP_STOP)) {
      acts.push({ label: this._t('mediaStop'), icon: 'mdi:stop',
        run: () => this._call('media_player', 'media_stop') });
    } else if (this._supports(MP_TURN_OFF)) {
      acts.push({ label: this._t('off'), icon: 'mdi:power',
        run: () => this._call('media_player', 'turn_off') });
    }

    const lines = this._lines();
    sheet().open({
      title: lines.top,
      state: lines.sub,
      value: this._displayValue(),
      accent: this._accent(),
      lang: this._lang,
      step: this._config.step,
      actions: acts.slice(0, 4),
      onInput: (v) => {
        this._local = v;
        this._localUntil = Date.now() + this._config.echo_ms;
        this._scheduleRender();
      },
      onCommit: (v) => this._commit(v),
    });
  }

  _render() {
    if (!this._card) return;
    const cfg = this._config;
    const s = this._stateObj;
    const broken = isBroken(s);
    const a = (s && s.attributes) || {};
    const idle = this._idle();
    const v = this._displayValue();
    const pct = Math.round(v * 100);

    this._card.classList.toggle('unavailable', broken);
    this._card.classList.toggle('on', !idle && !broken);
    this._elBadge.hidden = !broken;

    this._card.style.setProperty('--ns-fill', String(broken ? 0 : v));
    this._card.style.setProperty('--ns-fill-opacity', broken || idle ? '0' : '1');

    // Only touch src when the URL changes: same src reassigned is a re-decode,
    // and this runs on every volume frame.
    const art = cfg.show_art && !broken ? (a.entity_picture || null) : null;
    if (art !== this._artShown) {
      this._artShown = art;
      if (art) this._elImg.setAttribute('src', art);
      else this._elImg.removeAttribute('src');
      this._elArt.hidden = !art;
      this._elIconBox.hidden = !!art;
    }
    if (!art) {
      this._elIcon.setAttribute('icon', cfg.icon || a.icon || this._defaultIcon());
    }

    const lines = this._lines();
    const stamp = `${lines.top}|${lines.sub}|${pct}|${idle}|${broken}`;
    if (this._shown !== stamp) {
      this._shown = stamp;
      this._elValue.innerHTML = broken || idle || typeof a.volume_level !== 'number'
        ? '' : `${pct}<small>%</small>`;
      this._elName.textContent = lines.top;
      this._elSub.textContent = lines.sub;
    }
    setText(this._elBadge, this._t('offline'));

    if (this._buttons) {
      const playing = this._playing();
      this._buttons.forEach((b) => {
        const on = broken ? false : (b.def.bit === (MP_PLAY | MP_PAUSE)
          ? true : this._supports(b.def.bit));
        if (on) b.el.removeAttribute('disabled'); else b.el.setAttribute('disabled', '');
        if (b.def.key === 'play') {
          b.icon.setAttribute('icon', playing ? 'mdi:pause' : 'mdi:play');
        }
      });
    }
  }
}

/* ================================================================== *
 * Weather card
 *
 * Current conditions come off the entity. The forecast does not: since HA
 * 2024.4 it is a websocket subscription with a lifecycle of its own, so the
 * card subscribes once it has both a connection and a config, and drops the
 * subscription when it leaves the DOM. Panels get rebuilt on every page
 * swipe, and a leaked subscription per swipe would be a slow bleed.
 * ================================================================== */

const WEATHER_ICONS = {
  'clear-night': 'mdi:weather-night',
  cloudy: 'mdi:weather-cloudy',
  fog: 'mdi:weather-fog',
  hail: 'mdi:weather-hail',
  lightning: 'mdi:weather-lightning',
  'lightning-rainy': 'mdi:weather-lightning-rainy',
  partlycloudy: 'mdi:weather-partly-cloudy',
  pouring: 'mdi:weather-pouring',
  rainy: 'mdi:weather-rainy',
  snowy: 'mdi:weather-snowy',
  'snowy-rainy': 'mdi:weather-snowy-rainy',
  sunny: 'mdi:weather-sunny',
  windy: 'mdi:weather-windy',
  'windy-variant': 'mdi:weather-windy',
  exceptional: 'mdi:alert-circle-outline',
};

/* A condition in words: HA's own slugs are all in I18N as `cond.<slug>`;
   one HA has not invented yet is de-slugged, the way it always was. */
function conditionLabel(lang, slug) {
  const v = (I18N[lang] || I18N.en)['cond.' + slug];
  return v !== undefined ? v : slug.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase());
}

/* The rain in one forecast entry, as short as a tile allows: "80% · 1.2mm",
   "3% · 0mm", "40%". Null when the provider sends neither. `wet` is worth
   noticing: a real chance, or any amount at all. The app has the same
   function (lib/util/weather.dart); keep them saying the same thing. */
function rainOf(f, unit) {
  const prob = typeof f.precipitation_probability === 'number' ? f.precipitation_probability : null;
  const amount = typeof f.precipitation === 'number' ? f.precipitation : null;
  if (prob === null && amount === null) return null;
  const parts = [];
  if (prob !== null) parts.push(`${Math.round(prob)}%`);
  // the amount whenever it is known, dry hours too: the chance alone cannot
  // tell a drizzle from a downpour. No space before the unit: five tiles
  // across leave ~73 px, and "100% · 12 mm" needs 77.
  if (amount !== null) parts.push(amount > 0 ? `${fmt(amount, amount < 10 ? 1 : 0)}${unit}` : `0${unit}`);
  return { text: parts.join(' \u00b7 '), wet: (prob || 0) >= 30 || (amount || 0) > 0 };
}

/* When a forecast slot is over. HA sends a forecast when the provider updates
   it - hourly at best for most, and nothing while the house is quiet - so a
   list taken at 06:00 still opened at 06:00 by lunchtime (#17). An hour is
   over when the next one starts, a day at midnight, a twice-daily slot after
   twelve hours. A slot with no datetime never is: nothing to judge it by. */
const FORECAST_SPAN = { hourly: 3600000, twice_daily: 43200000 };

function forecastEnd(f, type) {
  const t = f && f.datetime ? Date.parse(f.datetime) : NaN;
  if (isNaN(t)) return Infinity;
  if (FORECAST_SPAN[type]) return t + FORECAST_SPAN[type];
  // the next midnight; the extra hour carries it over a 25-hour DST day
  return startOfDay(startOfDay(t) + DAY_MS + 3600000);
}

class NsPanelWeatherCard extends NsInfoCard {
  static get cardType() { return 'nspanel-weather-card'; }
  static get accent() { return '#7cc4ff'; }
  static get defaultOptions() {
    return {
      show_current: true, show_forecast: true, forecast_type: 'daily', forecast_count: 4,
      show_precipitation: false,
    };
  }

  static getStubConfig(hass) {
    const found = hass && hass.states
      ? Object.keys(hass.states).find((e) => e.indexOf('weather.') === 0)
      : null;
    return { entity: found || 'weather.home', height: 240 };
  }

  _teardown() {
    if (this._unsub) { this._unsub(); this._unsub = null; }
    if (this._fcTimer) { clearTimeout(this._fcTimer); this._fcTimer = null; }
    this._fcDue = null;
    this._wantSub = false;
    this._forecast = null;
  }

  _afterHass() {
    this._subscribeForecast();
  }

  connectedCallback() {
    super.connectedCallback();
    this._subscribeForecast();
  }

  _subscribeForecast() {
    const conn = this._hass && this._hass.connection;
    if (!conn || !this._config || !this._config.show_forecast) return;
    if (this._unsub || this._wantSub) return;             // already on, or in flight
    if (!conn.subscribeMessage) return;                   // very old frontend
    this._wantSub = true;
    conn.subscribeMessage(
      (msg) => {
        this._forecast = (msg && msg.forecast) || [];
        this._scheduleRender();
      },
      {
        type: 'weather/subscribe_forecast',
        forecast_type: this._config.forecast_type,
        entity_id: this._config.entity,
      }
    ).then((unsub) => {
      // The card can leave the DOM while the subscribe is still in flight.
      if (!this._wantSub) { unsub(); return; }
      this._unsub = unsub;
    }).catch(() => {
      // Older cores have no such command; the attribute fallback covers them.
      this._wantSub = false;
      this._scheduleRender();
    });
  }

  _forecastList() {
    const s = this._stateObj;
    const list = this._forecast ||
      (s && s.attributes && s.attributes.forecast) || [];
    const type = this._config.forecast_type;
    const now = Date.now();
    const left = list.filter((f) => forecastEnd(f, type) > now)
      .slice(0, clamp(this._config.forecast_count || 4, 1, 5));
    this._armForecast(left.length ? forecastEnd(left[0], type) : Infinity);
    return left;
  }

  /* One timer, to the moment the first slot shown is over, so the strip moves
     on by itself; it is armed again by the render that timer causes. */
  _armForecast(due) {
    if (due === this._fcDue) return;
    if (this._fcTimer) { clearTimeout(this._fcTimer); this._fcTimer = null; }
    this._fcDue = due;
    if (!isFinite(due) || !this.isConnected) return;
    this._fcTimer = setTimeout(() => {
      this._fcTimer = null;
      this._fcDue = null;
      this._scheduleRender();
    }, Math.min(Math.max(due - Date.now(), 0) + 1000, 2147483647));
  }

  _build() {
    if (this._built || !this._config) return;
    this._built = true;
    this.shadowRoot.innerHTML = `
      ${this._shell()}
        <div class="badge" hidden>Offline</div>
        <div class="content">
          <div class="row">
            <div class="icon"><ha-icon></ha-icon></div>
            <div class="big"></div>
          </div>
          <div>
            <div class="name"></div>
            <div class="sub"></div>
            <div class="fc"></div>
          </div>
        </div>
      </div>
    `;
    this._card = this.shadowRoot.querySelector('.card');
    this._elIcon = this.shadowRoot.querySelector('.icon ha-icon');
    this._elValue = this.shadowRoot.querySelector('.big');
    this._elName = this.shadowRoot.querySelector('.name');
    this._elSub = this.shadowRoot.querySelector('.sub');
    this._elBadge = this.shadowRoot.querySelector('.badge');
    this._elFc = this.shadowRoot.querySelector('.fc');
    // no current conditions: the title and the strip, nothing from the
    // provider to contradict a sensor of your own (#19)
    this._card.classList.toggle('fconly', !this._config.show_current);
    this._bindMoreInfo(this._card);
  }

  _render() {
    if (!this._card) return;
    const cfg = this._config;
    const s = this._stateObj;
    const broken = isBroken(s);
    const a = (s && s.attributes) || {};

    this._card.classList.toggle('unavailable', broken);
    this._elBadge.hidden = !broken;

    this._elIcon.setAttribute('icon',
      cfg.icon || WEATHER_ICONS[s ? s.state : ''] || 'mdi:weather-cloudy');
    this._elName.textContent = this._title();

    const temp = typeof a.temperature === 'number' ? a.temperature : null;
    const unit = (a.temperature_unit || '°');
    this._elValue.innerHTML = temp === null ? '—' : `${fmt(temp, 0)}<small>${unit}</small>`;

    const bits = [];
    if (s && s.state) bits.push(conditionLabel(this._lang, s.state));
    if (typeof a.humidity === 'number') bits.push(`${fmt(a.humidity, 0)}%`);
    if (typeof a.wind_speed === 'number') {
      bits.push(`${fmt(a.wind_speed, 0)} ${a.wind_speed_unit || ''}`.trim());
    }
    this._elSub.textContent = broken ? this._t('unavailable') : bits.join(' · ');
    setText(this._elBadge, this._t('offline'));

    this._renderForecast(unit, a.precipitation_unit || 'mm');
  }

  /* The forecast rebuilds only when the data actually changes - it arrives on
     its own subscription, not with every hass update, but a repaint per state
     change would still be wasteful. */
  _renderForecast(unit, rainUnit) {
    const list = this._config.show_forecast ? this._forecastList() : [];
    const rainy = !!this._config.show_precipitation;
    // the day names are words, so the language is part of what was drawn
    const stamp = this._lang + JSON.stringify(list.map((f) => [f.datetime, f.condition,
      f.temperature, f.templow, rainy && f.precipitation, rainy && f.precipitation_probability]));
    if (stamp === this._fcShown) return;
    this._fcShown = stamp;
    const days = this._t('daysShort');

    this._elFc.hidden = !list.length;
    this._elFc.innerHTML = '';
    list.forEach((f) => {
      const d = document.createElement('div');
      d.className = 'd';
      const when = f.datetime ? new Date(f.datetime) : null;
      const label = when
        ? (this._config.forecast_type === 'hourly'
          ? String(when.getHours()).padStart(2, '0')
          : days[when.getDay()])
        : '';
      const low = typeof f.templow === 'number' ? `<span>${fmt(f.templow, 0)}</span>` : '';
      d.innerHTML =
        `<div class="dd">${label}</div>` +
        `<ha-icon icon="${WEATHER_ICONS[f.condition] || 'mdi:weather-cloudy'}"></ha-icon>` +
        `<div class="dt">${fmt(f.temperature, 0)}${unit === '%' ? '' : ''}${low}</div>`;
      if (rainy) {
        const r = rainOf(f, rainUnit);
        const el = document.createElement('div');
        el.className = 'dr' + (r && r.wet ? ' wet' : '');
        el.textContent = r ? r.text : '\u2013';
        d.appendChild(el);
      }
      this._elFc.appendChild(d);
    });
  }
}

/* ================================================================== *
 * Clock card
 *
 * Panels idle far more than they are touched, and a wall panel showing the
 * time is doing something useful for free. One timer, aligned to the top of
 * the minute so the digits change when they should, writing textContent.
 * ================================================================== */

class NsPanelClockCard extends NsInfoCard {
  static get cardType() { return 'nspanel-clock-card'; }
  static get requiresEntity() { return false; }
  static get accent() { return '#7cc4ff'; }
  static get defaultOptions() {
    return { hour_24: true, show_date: true, show_seconds: false, entity: null, weather_entity: null };
  }

  static getStubConfig() { return { height: 200 }; }

  /* The optional entity is a line under the clock - a calendar's next event,
     an alarm, whatever the panel should say when nobody is touching it. */
  _entityIds() { return [this._config.entity, this._config.weather_entity].filter(Boolean); }

  _build() {
    if (this._built || !this._config) return;
    this._built = true;
    const wx = !!this._config.weather_entity;
    // the time's width in ems, a little over: 00:00, then :00, then am/pm
    const em = 2.6 + (this._config.show_seconds ? 1.4 : 0) + (this._config.hour_24 ? 0 : 0.75);
    this.shadowRoot.innerHTML = `
      ${this._shell()}
        <div class="content" style="justify-content:center">
          <div class="clock-layout${wx ? ' wx' : ''}">
            <div class="clock-main">
              <div class="clock-t" style="--em:${em}"></div>
              <div class="clock-d"></div>
              <div class="sub" style="margin-top:8px"></div>
            </div>
            <div class="clock-weather" ${wx ? '' : 'hidden'}>
              <ha-icon class="clock-weather-icon"></ha-icon>
              <div class="clock-weather-temp"></div>
              <div class="clock-weather-condition"></div>
              <div class="clock-weather-wind"></div>
            </div>
          </div>
        </div>
      </div>
    `;
    this._card = this.shadowRoot.querySelector('.card');
    this._elTime = this.shadowRoot.querySelector('.clock-t');
    this._elDate = this.shadowRoot.querySelector('.clock-d');
    this._elSub = this.shadowRoot.querySelector('.sub');
    this._elWeatherIcon = this.shadowRoot.querySelector('.clock-weather-icon');
    this._elWeatherTemp = this.shadowRoot.querySelector('.clock-weather-temp');
    this._elWeatherCondition = this.shadowRoot.querySelector('.clock-weather-condition');
    this._elWeatherWind = this.shadowRoot.querySelector('.clock-weather-wind');
    if (this._config.entity) this._bindMoreInfo(this._card);
    this._startTimer();
  }

  connectedCallback() {
    super.connectedCallback();
    this._startTimer();
  }

  _teardown() {
    if (this._timer) { clearTimeout(this._timer); this._timer = null; }
  }

  /* Re-armed each tick against the wall clock rather than set on an interval,
     so it cannot drift and cannot fire twice in a second after a resume. */
  _startTimer() {
    this._teardown();
    // connectedCallback can land before setConfig - HA is free to attach the
    // element first - and a tick without a config throws inside a custom
    // element reaction, where nothing catches it. setConfig starts the timer.
    if (!this.isConnected || !this._config) return;
    const tick = () => {
      this._scheduleRender();
      const now = Date.now();
      const period = this._config.show_seconds ? 1000 : 60000;
      this._timer = setTimeout(tick, period - (now % period) + 20);
    };
    tick();
  }

  _render() {
    if (!this._elTime) return;
    const cfg = this._config;
    const now = new Date();
    let h = now.getHours();
    let suffix = '';
    if (!cfg.hour_24) {
      suffix = h < 12 ? 'am' : 'pm';
      h = h % 12 || 12;
    }
    const hh = cfg.hour_24 ? String(h).padStart(2, '0') : String(h);
    const mm = String(now.getMinutes()).padStart(2, '0');
    const ss = cfg.show_seconds ? ':' + String(now.getSeconds()).padStart(2, '0') : '';
    this._elTime.innerHTML = `${hh}:${mm}${ss}` + (suffix ? `<small>${suffix}</small>` : '');

    this._elDate.hidden = !cfg.show_date;
    if (cfg.show_date) {
      // "Monday 13 November", "maandag 13 november", "Montag, 13. November"
      this._elDate.textContent = this._t('longDate', this._t('daysLong')[now.getDay()],
        now.getDate(), this._t('months')[now.getMonth()]);
    }

    const s = cfg.entity ? this._state(cfg.entity) : null;
    const line = s
      ? (this._config.title ? `${this._config.title}: ` : '') +
        (s.attributes && s.attributes.message ? s.attributes.message : s.state)
      : '';
    this._elSub.textContent = line;
    this._elSub.hidden = !line;

    const weather = cfg.weather_entity ? this._state(cfg.weather_entity) : null;
    if (cfg.weather_entity) {
      const a = (weather && weather.attributes) || {};
      this._elWeatherIcon.setAttribute('icon',
        WEATHER_ICONS[weather ? weather.state : ''] || 'mdi:weather-cloudy');
      setText(this._elWeatherTemp, typeof a.temperature === 'number'
        ? `${fmt(a.temperature, 0)}${a.temperature_unit || '°'}` : '—');
      setText(this._elWeatherCondition, isBroken(weather)
        ? this._t('unavailable') : conditionLabel(this._lang, weather.state));
      setText(this._elWeatherWind, typeof a.wind_speed === 'number'
        ? `${this._t('wind')} ${fmt(a.wind_speed, 0)} ${a.wind_speed_unit || ''}`.trim() : '');
    }
  }
}

/* ================================================================== *
 * Calendar card - what is coming up
 *
 * The bins on Thursday, a birthday on Sunday: things a wall panel should say
 * without being asked. A calendar entity's state only carries the next event,
 * so the list comes from Home Assistant's calendar/event/subscribe, which
 * pushes the whole window and pushes it again when it changes. Cores older
 * than that command (2026.5) get the REST endpoint inside the HA frontend,
 * polled slowly; with neither - the kiosk page against an old core - each
 * calendar still shows the one event its state carries.
 *
 * The rows are rebuilt only when what they show changes, which is a few times
 * a day. The one timer wakes at the next event's end or at midnight, whichever
 * comes first: an event that is over drops off, and "Tomorrow" becomes
 * "Today" when it should, without polling anything.
 * ================================================================== */

const CALENDAR_CSS = `
.evs {
  position: relative;
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
  overflow: hidden;
  pointer-events: auto;
}
.ev {
  flex: none;
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 48px;
  padding: 6px 12px 6px 10px;
  border-left: 4px solid var(--ev-color, var(--ns-accent));
  border-radius: 12px;
  background: var(--ev-bg, rgba(255,255,255,.06));
  cursor: pointer;
}
.ev .ed {
  flex: none;
  width: 72px;
  font-size: 13px;
  font-weight: 600;
  color: var(--ns-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.ev .eb { min-width: 0; flex: 1 1 auto; }
.ev .es {
  font-size: 16px;
  font-weight: 600;
  line-height: 20px;
  color: var(--ev-text, var(--ns-text));
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.ev .et {
  font-size: 13px;
  line-height: 16px;
  color: var(--ns-muted);
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.calempty {
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  color: var(--ns-muted);
}
.calempty ha-icon { --mdc-icon-size: 40px; color: var(--ns-accent); }
.calempty div { font-size: 17px; font-weight: 600; }
`;

const DAY_MS = 86400000;

function startOfDay(t) {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/* A calendar date in any of the shapes HA sends: "2026-12-10" (all day, which
   is local midnight - new Date() would read it as UTC midnight and slide it a
   day west of Greenwich), an ISO date-time, the state attributes'
   "2026-12-10 08:00:00", or the REST API's {date} / {dateTime}. */
function parseCalDate(v) {
  if (v && typeof v === 'object') v = v.dateTime || v.date;
  if (typeof v !== 'string' || !v) return null;
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (m) return { t: new Date(+m[1], +m[2] - 1, +m[3]).getTime(), day: true };
  m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})(?::(\d{2}))?$/.exec(v);
  if (m) {
    return { t: new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)).getTime(), day: false };
  }
  const t = Date.parse(v);
  return isNaN(t) ? null : { t, day: false };
}

/* One event, whatever it came from; null when it cannot be placed in time. */
function calEvent(raw, entity) {
  if (!raw) return null;
  const a = parseCalDate(raw.start);
  if (!a) return null;
  const b = parseCalDate(raw.end);
  const allDay = raw.all_day === true || a.day;
  // a missing end is a moment, or a day for an all-day event
  const end = b ? b.t : a.t + (allDay ? DAY_MS : 0);
  return { summary: String(raw.summary || raw.message || ''), start: a.t, end, allDay, entity };
}

class NsPanelCalendarCard extends NsInfoCard {
  static get cardType() { return 'nspanel-calendar-card'; }
  static get requiresEntity() { return false; }
  static get extraCss() { return CALENDAR_CSS; }
  static get accent() { return '#a78bfa'; }
  static get defaultOptions() {
    return { entities: [], days: 7, max_events: 5, hour_24: true, colors: null, height: 260 };
  }

  static getStubConfig(hass) {
    const found = hass && hass.states
      ? Object.keys(hass.states).filter((e) => e.indexOf('calendar.') === 0).slice(0, 2)
      : [];
    return { entities: found.length ? found : ['calendar.example'] };
  }

  constructor() {
    super();
    this._events = {};      // entity -> [event], or absent until it has answered
    this._unsubs = [];
    this._timers = [];
    this._gen = 0;          // bumped on every teardown, so a late answer is dropped
    this._subbed = false;
    this._tick = null;
  }

  setConfig(config) {
    super.setConfig(config);
    if (!this._items.length) {
      throw new Error(`${this.constructor.cardType}: "entities" needs at least one calendar`);
    }
    this._rules = this._compileRules();
    this._subscribe();
  }

  /* Each item is "calendar.x" or {entity, name, color}. */
  get _items() {
    const list = Array.isArray(this._config.entities) ? this._config.entities : [];
    return list
      .map((it) => (typeof it === 'string' ? { entity: it } : it))
      .filter((it) => it && it.entity);
  }

  _entityIds() { return this._items.map((i) => i.entity); }

  get _days() { return clamp(Math.round(this._config.days) || 7, 1, 62); }

  /* colors: [{match, color, background}]. The first whose match finds the
     title wins - "Bio" before "Rest" reads the way a person would sort it.
     The match is a case-insensitive regex; one that does not compile is taken
     as plain text, so "Papier (blau)" still works without escaping. */
  _compileRules() {
    const list = Array.isArray(this._config.colors) ? this._config.colors : [];
    return list.filter((r) => r && r.match != null && r.match !== '').map((r) => {
      let re;
      try { re = new RegExp(String(r.match), 'i'); } catch (e) {
        re = new RegExp(String(r.match).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      }
      return { re, color: r.color || r.colour || null, background: r.background || null };
    });
  }

  _ruleFor(summary) {
    for (let i = 0; i < this._rules.length; i++) {
      if (this._rules[i].re.test(summary)) return this._rules[i];
    }
    return null;
  }

  connectedCallback() {
    super.connectedCallback();
    this._subscribe();
  }

  _afterHass() { this._subscribe(); }

  _teardown() {
    this._gen++;
    this._subbed = false;
    this._unsubs.forEach((u) => { try { u(); } catch (e) { /* already gone */ } });
    this._unsubs = [];
    this._timers.forEach((t) => clearTimeout(t));
    this._timers = [];
    if (this._tick) { clearTimeout(this._tick); this._tick = null; }
  }

  /* The window is today's midnight to `days` later, fixed at subscribe time;
     the timer re-subscribes when the day turns over. Events already fetched
     stay on screen until the new answer replaces them, so nothing flickers. */
  _subscribe() {
    if (this._subbed || !this.isConnected || !this._config || !this._hass) return;
    this._subbed = true;
    const gen = this._gen;
    const from = startOfDay(Date.now());
    const to = from + this._days * DAY_MS;
    this._windowDay = from;
    const conn = this._hass.connection;
    this._items.forEach((item) => {
      const id = item.entity;
      const take = (list) => {
        if (gen !== this._gen) return;
        this._events[id] = (Array.isArray(list) ? list : [])
          .map((raw) => calEvent(raw, id)).filter(Boolean);
        this._scheduleRender();
      };
      if (conn && conn.subscribeMessage) {
        conn.subscribeMessage((msg) => take(msg && msg.events), {
          type: 'calendar/event/subscribe',
          entity_id: id,
          start: new Date(from).toISOString(),
          end: new Date(to).toISOString(),
        }).then((unsub) => {
          if (gen !== this._gen) unsub(); else this._unsubs.push(unsub);
        }).catch(() => this._fetch(id, from, to, gen, take));
      } else {
        this._fetch(id, from, to, gen, take);
      }
    });
  }

  /* An older core: the REST endpoint the HA calendar panel itself uses, every
     fifteen minutes. Without callApi (the kiosk page) there is nothing to ask,
     and the entity's own next event stands in. */
  _fetch(id, from, to, gen, take) {
    if (gen !== this._gen || !this._hass || typeof this._hass.callApi !== 'function') return;
    const q = `?start=${encodeURIComponent(new Date(from).toISOString())}` +
      `&end=${encodeURIComponent(new Date(to).toISOString())}`;
    this._hass.callApi('GET', `calendars/${id}${q}`).then(take).catch(() => {});
    this._timers.push(setTimeout(() => this._fetch(id, from, to, gen, take), 15 * 60000));
  }

  /* Until a calendar has answered - or when it never can - its state's own
     next event: message, start_time, end_time, all_day. */
  _fromState(id) {
    const s = this._state(id);
    const a = s && s.attributes;
    if (!a || !a.message || !a.start_time) return [];
    const e = calEvent({ summary: a.message, start: a.start_time, end: a.end_time,
      all_day: a.all_day }, id);
    return e ? [e] : [];
  }

  _time(t) {
    const d = new Date(t);
    let h = d.getHours();
    const mm = String(d.getMinutes()).padStart(2, '0');
    if (this._config.hour_24) return `${String(h).padStart(2, '0')}:${mm}`;
    const suffix = h < 12 ? 'am' : 'pm';
    h = h % 12 || 12;
    return `${h}:${mm}${suffix}`;
  }

  _dayLabel(t, today) {
    const day = startOfDay(Math.max(t, today));
    if (day === today) return this._t('calToday');
    if (day === startOfDay(today + DAY_MS + 3600000)) return this._t('calTomorrow');
    const d = new Date(day);
    return this._t('shortDate', this._t('daysShort')[d.getDay()], d.getDate(),
      this._t('months')[d.getMonth()].slice(0, 3), d.getMonth() + 1);
  }

  _build() {
    if (this._built || !this._config) return;
    this._built = true;
    this.shadowRoot.innerHTML = `
      ${this._shell()}
        <div class="content" style="justify-content:flex-start">
          <div class="evs"></div>
          <div class="calempty" hidden>
            <ha-icon icon="mdi:calendar-check"></ha-icon>
            <div></div>
          </div>
        </div>
      </div>
    `;
    this._card = this.shadowRoot.querySelector('.card');
    this._list = this.shadowRoot.querySelector('.evs');
    this._empty = this.shadowRoot.querySelector('.calempty');
    this._emptyText = this._empty.querySelector('div');
    this._shown = null;
  }

  _upcoming(now) {
    const end = this._windowDay ? this._windowDay + this._days * DAY_MS
      : startOfDay(now) + this._days * DAY_MS;
    const all = [];
    this._items.forEach((item) => {
      const list = this._events[item.entity] || this._fromState(item.entity);
      list.forEach((e) => {
        if (e.end > now && e.start < end) all.push(Object.assign({ item }, e));
      });
    });
    all.sort((x, y) => (x.start - y.start) || x.summary.localeCompare(y.summary));
    return all.slice(0, clamp(Math.round(this._config.max_events) || 5, 1, 20));
  }

  _render() {
    if (!this._list) return;
    const now = Date.now();
    const today = startOfDay(now);
    // a new day moves the window: subscribe again for it
    if (this._subbed && this._windowDay && today !== this._windowDay) {
      this._teardown();
      this._subscribe();
    }
    const list = this._upcoming(now);
    this._arm(list, now, today);

    const stamp = this._lang + today + JSON.stringify(list.map((e) =>
      [e.entity, e.summary, e.start, e.end, e.allDay, e.start <= now]));
    if (stamp === this._shown) return;
    this._shown = stamp;

    setText(this._emptyText, this._t('calNothing'));
    this._empty.hidden = list.length > 0;
    this._list.hidden = list.length === 0;
    this._list.replaceChildren();
    let lastLabel = null;
    list.forEach((e) => {
      const row = document.createElement('div');
      row.className = 'ev';
      const rule = this._ruleFor(e.summary);
      const stripe = (rule && rule.color) || e.item.color;
      if (stripe) row.style.setProperty('--ev-color', cssColor(stripe));
      if (rule && rule.color) row.style.setProperty('--ev-text', cssColor(rule.color));
      if (rule && rule.background) row.style.setProperty('--ev-bg', cssColor(rule.background));

      // the date once per day; the rows under it leave the column empty
      const label = this._dayLabel(e.start, today);
      const ed = document.createElement('div');
      ed.className = 'ed';
      ed.textContent = label === lastLabel ? '' : label;
      lastLabel = label;

      const body = document.createElement('div');
      body.className = 'eb';
      const title = document.createElement('div');
      title.className = 'es';
      title.textContent = e.summary;      // the user's text: never innerHTML
      const when = document.createElement('div');
      when.className = 'et';
      const name = e.item.name ? ` · ${e.item.name}` : '';
      when.textContent = (e.allDay ? this._t('calAllDay')
        : (e.start <= now ? this._t('calUntil', this._time(e.end)) : this._time(e.start))) + name;
      body.append(title, when);
      row.append(ed, body);
      row.addEventListener('click', () => this._tap(e.entity));
      this._list.appendChild(row);
    });

    // Rows that would be cut in half are hidden instead. One layout read per
    // change of list, not per frame; skipped while the card has no size yet.
    const room = this._list.clientHeight;
    if (room > 0) {
      Array.prototype.forEach.call(this._list.children, (row) => {
        row.hidden = row.offsetTop + row.offsetHeight > room;
      });
    }
  }

  /* One timer: the next moment the list would read differently - an event
     ending, or midnight. Starts only matter once they are past "now", which
     the end of the previous thing or midnight already covers; a timed event
     starting turns its time into "until", so that counts as well. */
  _arm(list, now, today) {
    if (this._tick) { clearTimeout(this._tick); this._tick = null; }
    if (!this.isConnected) return;
    let next = startOfDay(today + DAY_MS + 3600000);
    list.forEach((e) => {
      if (e.end > now && e.end < next) next = e.end;
      if (!e.allDay && e.start > now && e.start < next) next = e.start;
    });
    this._tick = setTimeout(() => { this._tick = null; this._scheduleRender(); },
      Math.max(1000, next - now + 500));
  }
}

/* ================================================================== *
 * Markdown card - text you write yourself, with templates in it
 *
 * Home Assistant renders the Jinja (render_template is a subscription: it
 * sends the text again whenever an entity the template reads changes), so
 * the panel never evaluates a template itself. Markdown is the subset a
 * panel tile can hold - headings, lists, rules, paragraphs and the four
 * inline marks - and is built as DOM nodes with textContent, never
 * innerHTML: the text comes from a template, and a template can say
 * anything. The same subset is parsed by the app (lib/util/markdown.dart).
 * ================================================================== */

const MD_HEADING = /^(#{1,3})\s+(.*?)\s*#*\s*$/;
const MD_BULLET = /^\s*[-*+]\s+(.*)$/;
const MD_ORDERED = /^\s*(\d+)[.)]\s+(.*)$/;
const MD_RULE = /^\s*([-*_])(\s*\1){2,}\s*$/;
/* A mark opens before a non-space and closes after one, as in CommonMark, so
   `5 * 3 * 2` stays arithmetic. An underscore inside a word is never a mark -
   `sensor_living_room` and `not_home` are what templates print all day - while
   an asterisk inside a word still is, as in HA's own markdown card. The app's
   lib/util/markdown.dart carries the same expression.
   Groups: 1-2 bold (`**`, `__`), 3 strike, 4 code, 5-6 italic (`*`, `_`). */
const MD_INLINE = new RegExp(
  '\\*\\*(?=\\S)(.+?)(?<=\\S)\\*\\*' +
  '|(?<![\\p{L}\\p{N}_])__(?=\\S)(.+?)(?<=\\S)__(?![\\p{L}\\p{N}_])' +
  '|~~(.+?)~~' +
  '|`([^`]+)`' +
  '|\\*(?=\\S)(.+?)(?<=\\S)\\*' +
  '|(?<![\\p{L}\\p{N}_])_(?=\\S)(.+?)(?<=\\S)_(?![\\p{L}\\p{N}_])',
  'gu'
);

function parseMarkdown(source) {
  const out = [];
  let para = [];
  const flush = () => {
    if (para.length) out.push({ kind: 'p', text: para.join('\n') });
    para = [];
  };
  String(source || '').replace(/\r\n/g, '\n').split('\n').forEach((raw) => {
    const line = raw.replace(/\s+$/, '');
    if (!line.trim()) { flush(); return; }
    // a rule before a bullet: `---` would otherwise read as an item
    if (MD_RULE.test(line)) { flush(); out.push({ kind: 'hr' }); return; }
    let m = MD_HEADING.exec(line);
    if (m) { flush(); out.push({ kind: 'h', level: m[1].length, text: m[2] }); return; }
    m = MD_BULLET.exec(line);
    if (m) { flush(); out.push({ kind: 'li', marker: '•', text: m[1] }); return; }
    m = MD_ORDERED.exec(line);
    if (m) { flush(); out.push({ kind: 'li', marker: m[1] + '.', text: m[2] }); return; }
    para.push(line.trim());
  });
  flush();
  return out;
}

/* Inline marks into `parent`, as nodes. A newline is a <br>, as in HA. */
function appendInline(parent, text) {
  let at = 0;
  let m;
  const plain = (t) => {
    t.split('\n').forEach((part, i) => {
      if (i > 0) parent.appendChild(document.createElement('br'));
      if (part) parent.appendChild(document.createTextNode(part));
    });
  };
  const re = new RegExp(MD_INLINE.source, 'gu');   // a fresh lastIndex per call
  while ((m = re.exec(text)) !== null) {
    if (m.index > at) plain(text.slice(at, m.index));
    let el;
    const bold = m[1] !== undefined ? m[1] : m[2];
    const italic = m[5] !== undefined ? m[5] : m[6];
    if (bold !== undefined) { el = document.createElement('strong'); appendInline(el, bold); }
    else if (m[3] !== undefined) { el = document.createElement('s'); el.textContent = m[3]; }
    else if (m[4] !== undefined) { el = document.createElement('code'); el.textContent = m[4]; }
    else { el = document.createElement('em'); appendInline(el, italic); }
    parent.appendChild(el);
    at = re.lastIndex;
  }
  if (at < text.length) plain(text.slice(at));
}

class NsPanelMarkdownCard extends NsInfoCard {
  static get cardType() { return 'nspanel-markdown-card'; }
  static get requiresEntity() { return false; }
  static get accent() { return '#f2f4f7'; }
  static get defaultOptions() {
    return { content: '', align: 'start', transparent: false, more_info: false };
  }

  static getStubConfig() {
    return {
      height: 200,
      content: "## Hallway\nThe sun is **{{ states('sun.sun') | replace('_', ' ') }}**.",
    };
  }

  static get extraCss() {
    return `
.card.md-card.transparent { background: transparent; }
.md-card .content { justify-content: flex-start; gap: 12px; }
.md-card.transparent .content { padding: 2px 4px; }
.md-card.center .content { justify-content: center; }
.md-head { display: flex; align-items: center; gap: 14px; flex: none; }
.md-head .md-title { font-size: 22px; font-weight: 600; min-width: 0;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.md { flex: 0 1 auto; min-height: 0; overflow: hidden; font-size: 18px; line-height: 1.35;
  font-weight: 500; }
.md-card.center .md { text-align: center; }
.md > * + * { margin-top: 10px; }
.md > .li + .li { margin-top: 4px; }
.md .h { color: var(--ns-accent); font-weight: 700; line-height: 1.15; letter-spacing: -0.01em; }
.md .h1 { font-size: 34px; }
.md .h2 { font-size: 26px; }
.md .h3 { font-size: 21px; }
.md .li { display: flex; gap: 6px; }
.md-card.center .md .li { justify-content: center; }
.md .mk { color: var(--ns-accent); flex: none; min-width: 14px; }
.md hr { border: 0; height: 1px; background: rgba(255,255,255,.18); margin: 10px 0 0; }
.md code { font-family: monospace; background: rgba(255,255,255,.10); border-radius: 4px;
  padding: 0 4px; }
.md .err { color: var(--ns-danger, #f87171); font-size: 14px; }
`;
  }

  get _isTemplate() {
    const c = String(this._config.content || '');
    return c.indexOf('{{') !== -1 || c.indexOf('{%') !== -1;
  }

  _entityIds() { return []; }

  _teardown() {
    if (this._unsub) { this._unsub(); this._unsub = null; }
    this._wantSub = false;
    this._rendered = null;
    this._error = null;
    this._shown = null;
  }

  _afterHass() { this._subscribe(); }

  connectedCallback() {
    super.connectedCallback();
    this._subscribe();
  }

  _subscribe() {
    const conn = this._hass && this._hass.connection;
    if (!conn || !this._config || !this._isTemplate || !this.isConnected) return;
    if (this._unsub || this._wantSub) return;            // already on, or in flight
    this._wantSub = true;
    conn.subscribeMessage(
      (msg) => {
        if (msg && msg.result !== undefined) { this._rendered = String(msg.result); this._error = null; }
        else if (msg && msg.error) this._error = String(msg.error);
        this._scheduleRender();
      },
      { type: 'render_template', template: this._config.content, strict: false, report_errors: true }
    ).then((unsub) => {
      // the card can leave the DOM while the subscribe is still in flight
      if (!this._wantSub) { unsub(); return; }
      this._unsub = unsub;
    }).catch((e) => {
      this._wantSub = false;
      this._error = (e && e.message) || 'template refused';
      this._scheduleRender();
    });
  }

  _build() {
    if (this._built || !this._config) return;
    this._built = true;
    const cfg = this._config;
    const cls = ['md-card', cfg.transparent ? 'transparent' : '', cfg.align === 'center' ? 'center' : '']
      .join(' ');
    this.shadowRoot.innerHTML = `
      ${this._shell(cls)}
        <div class="content">
          <div class="md-head" hidden>
            <div class="icon" hidden><ha-icon></ha-icon></div>
            <div class="md-title"></div>
          </div>
          <div class="md"></div>
        </div>
      </div>
    `;
    this._elMd = this.shadowRoot.querySelector('.md');
    const head = this.shadowRoot.querySelector('.md-head');
    const title = cfg.title || cfg.name;
    head.hidden = !title && !cfg.icon;
    const icon = this.shadowRoot.querySelector('.md-head .icon');
    icon.hidden = !cfg.icon;
    if (cfg.icon) icon.querySelector('ha-icon').setAttribute('icon', cfg.icon);
    this.shadowRoot.querySelector('.md-title').textContent = title || '';
    this._shown = null;
    this._scheduleRender();
  }

  _render() {
    if (!this._elMd) return;
    let text;
    let error = null;
    if (!this._isTemplate) text = this._config.content || '';
    else if (this._rendered !== null && this._rendered !== undefined) text = this._rendered;
    else if (this._error) error = this._error;
    else text = '…';
    const key = error !== null ? '\u0000' + error : text;
    if (key === this._shown) return;          // HA re-sends unchanged text; do no DOM work
    this._shown = key;
    const md = this._elMd;
    while (md.firstChild) md.removeChild(md.firstChild);
    if (error !== null) {
      const el = document.createElement('div');
      el.className = 'err';
      el.textContent = error;
      md.appendChild(el);
      return;
    }
    parseMarkdown(text).forEach((b) => {
      let el;
      if (b.kind === 'hr') {
        el = document.createElement('hr');
      } else if (b.kind === 'li') {
        el = document.createElement('div');
        el.className = 'li';
        const mk = document.createElement('span');
        mk.className = 'mk';
        mk.textContent = b.marker;
        const body = document.createElement('span');
        appendInline(body, b.text);
        el.appendChild(mk);
        el.appendChild(body);
      } else {
        el = document.createElement('div');
        el.className = b.kind === 'h' ? 'h h' + b.level : 'p';
        appendInline(el, b.text);
      }
      md.appendChild(el);
    });
  }
}

/* ================================================================== *
 * Probe - what is this panel actually running?
 *
 * Drop it on a dashboard once, read the numbers off the glass, delete it.
 * ================================================================== */

class NsPanelProbeCard extends HTMLElement {
  static getStubConfig() { return {}; }
  setConfig(c) { this._config = c || {}; this._render(); }
  set hass(h) { this._hass = h; }
  getCardSize() { return 8; }

  connectedCallback() { this._render(); }

  _render() {
    if (!this.shadowRoot) this.attachShadow({ mode: 'open' });
    if (this._done) return;
    this._done = true;

    const ua = navigator.userAgent;
    const chrome = (/Chrome\/(\d+)/.exec(ua) || [])[1] || '?';
    const wv = /; wv\)/.test(ua) ? 'WebView' : 'Browser';
    const supports = (prop, val) => {
      try { return CSS.supports(prop, val); } catch (e) { return false; }
    };

    /* Named off the physical resolution rather than the user agent: both panels
       ship the same Android 8.1 build and their UA strings do not tell them
       apart (a Pro 120 reports ro.product.model=px30_evb, an unrenamed Rockchip
       BSP string, so that is no help either). Taken from screen rather than the
       viewport because a browser's own chrome comes off innerHeight and would
       drag the number below any tolerance; screen is also density-independent,
       where the CSS viewport moves with `wm density`. Landscape counts - the
       Pro 120 rotates, the Pro 86 does not. */
    const pw = Math.round(window.screen.width * window.devicePixelRatio);
    const ph = Math.round(window.screen.height * window.devicePixelRatio);
    const panel = (w, h) => {
      const near = (a, b) => Math.abs(a - b) <= 24;
      if (near(w, 480) && near(h, 480)) return 'NSPanel Pro 86';
      if (near(w, 750) && near(h, 1334)) return 'NSPanel Pro 120 (portrait)';
      if (near(w, 1334) && near(h, 750)) return 'NSPanel Pro 120 (landscape)';
      return 'not a known panel';
    };

    const rows = [
      ['viewport', `${window.innerWidth} x ${window.innerHeight} CSS px`],
      ['devicePixelRatio', String(window.devicePixelRatio)],
      ['physical', `${pw} x ${ph} device px`],
      ['panel', panel(pw, ph)],
      ['chromium', `${chrome} (${wv})`],
      ['touch points', String(navigator.maxTouchPoints)],
      ['cores', String(navigator.hardwareConcurrency || '?')],
      ['memory', navigator.deviceMemory ? `${navigator.deviceMemory} GB` : 'not reported'],
      ['PointerEvent', String(typeof window.PointerEvent === 'function')],
      ['ResizeObserver', String(typeof window.ResizeObserver === 'function')],
      ['flex gap', String(supports('gap', '1px'))],
      ['aspect-ratio', String(supports('aspect-ratio', '1/1'))],
      ['dvh units', String(supports('height', '1dvh'))],
      ['color-mix()', String(supports('color', 'color-mix(in srgb, red, blue)'))],
      [':has()', String(supports('selector(:has(a))', '') || (() => {
        try { document.querySelector(':has(*)'); return true; } catch (e) { return false; }
      })())],
      ['backdrop-filter', String(supports('backdrop-filter', 'blur(2px)'))],
      ['WebGL', String((() => {
        try {
          const c = document.createElement('canvas');
          return !!(c.getContext('webgl') || c.getContext('experimental-webgl'));
        } catch (e) { return false; }
      })())],
    ];

    this.shadowRoot.innerHTML = `
      <style>
        :host { display: block; }
        .p {
          background: #16191f;
          color: #f2f4f7;
          border-radius: 22px;
          padding: 16px 18px;
          font-family: "Roboto Mono", ui-monospace, monospace;
          font-size: 13px;
          line-height: 1.7;
        }
        h3 { margin: 0 0 10px; font-size: 15px; letter-spacing: .1em;
             text-transform: uppercase; color: #98a1b0; font-weight: 700; }
        .r { display: flex; justify-content: space-between; gap: 12px;
             border-bottom: 1px solid rgba(255,255,255,.06); padding: 3px 0; }
        .k { color: #98a1b0; }
        .v { text-align: right; word-break: break-word; }
        .v.no { color: #f87171; }
        .v.yes { color: #6ee7b7; }
        .fps { color: #ffb74a; }
        .ua { margin-top: 10px; color: #6b7482; font-size: 11px; word-break: break-all; }
      </style>
      <div class="p">
        <h3>Panel probe · v${NSPANEL_VERSION}</h3>
        ${rows.map(([k, v]) => {
          const cls = v === 'true' ? ' yes' : v === 'false' ? ' no' : '';
          return `<div class="r"><span class="k">${k}</span><span class="v${cls}">${v}</span></div>`;
        }).join('')}
        <div class="r"><span class="k">paint fps</span><span class="v fps" id="fps">measuring…</span></div>
        <div class="ua">${ua}</div>
      </div>
    `;

    // a short animation-frame sample, then stop - never leave a wall panel busy
    const el = this.shadowRoot.getElementById('fps');
    let frames = 0;
    const t0 = performance.now();
    const tick = () => {
      frames++;
      const dt = performance.now() - t0;
      if (dt < 2000) { requestAnimationFrame(tick); return; }
      el.textContent = `${Math.round((frames / dt) * 1000)} fps (idle)`;
    };
    requestAnimationFrame(tick);
  }
}


/* ================================================================== *
 * Visual editor
 *
 * HA calls Card.getConfigElement() to build the GUI editor behind the
 * dashboard's pencil. The form is driven by ha-form, the frontend's own
 * schema-rendered form, so the controls are the ones HA users already know
 * (entity picker, icon picker, switches) and this file still ships no
 * dependencies of its own.
 *
 * KEEP IN SYNC: every option in NsBaseCard.setConfig's defaults literal and in
 * the README's shared-options table needs a row in SHARED_SCHEMA below, or the
 * GUI will silently drop it. The three lists are one list in three places.
 *
 * `presets` is deliberately absent - it is a list of objects, which ha-form has
 * no control for. The editor says so and leaves that key untouched, so
 * switching to the GUI never destroys presets written in YAML.
 * ================================================================== */

const EDITOR_LABELS = {
  entity: 'Entity',
  presets: 'Presets',
  entities: 'Entities',
  buttons: 'Buttons',
  switches: 'Switches',
  detail_entity: 'Long-press detail entity',
  severity: 'Severity colours',
  name: 'Name',
  brightness_pct: 'Brightness (%)',
  color_temp_kelvin: 'Colour temperature (K)',
  rgb_color: 'Colour',
  effect: 'Effect',
  scene: 'Scene',
  position: 'Position (%)',
  temperature: 'Temperature',
  hvac_mode: 'HVAC mode',
  preset_mode: 'Preset mode',
  source: 'Source',
  media_content_id: 'Media id',
  media_content_type: 'Media type',
  volume_pct: 'Volume (%)',
  service: 'Service (instead of the entity\'s own)',
  data: 'Service data',
  problem_when: 'Problem when the state is',
  above: 'Above',
  below: 'Below',
  color: 'Colour (hex)',
  on_text: 'Text while on',
  off_text: 'Text while off',
  show_name: 'Show names',
  show_precipitation: 'Show the chance and amount of rain',
  show_state: 'Show the state line',
  interval: 'Seconds between pictures',
  fit: 'Picture fit',
  state_entity: 'Lit while this entity is on',
  dots: 'Page dots',
  start: 'Start on page',
  card_spacing: 'Space between pages (px)',
  cards: 'Pages (cards)',
  title: 'Title',
  icon: 'Icon',
  height: 'Height (px)',
  accent: 'Accent colour (hex)',
  show_presets: 'Show presets',
  live: 'Update while dragging',
  echo_ms: 'Ignore state echo (ms)',
  drag_travel: 'Drag travel (px, 0 = card height)',
  swipe_safe: 'Let sideways drags change page',
  swap_press_actions: 'Swap tap and hold actions',
  long_press: 'Detail action (hold, or tap when swapped)',
  tap: 'Tap action',
  tap_action: 'What a tap does (blank = more-info)',
  long_press_ms: 'Long press (ms)',
  step: 'Step for the +/- buttons',
  haptics: 'Haptics',
  more_info: 'Tap opens more-info',
  follow_color: 'Use the light\'s own colour',
  secondary: 'Second entity (shown underneath)',
  unit: 'Unit (blank = the entity\'s own)',
  decimals: 'Decimals',
  min: 'Range minimum',
  max: 'Range maximum',
  bar: 'Show the level as a bar',
  show_icons: 'Show icons',
  only_problems: 'Only show what is wrong',
  columns: 'Columns',
  all_clear: 'All-clear text',
  show_current: 'Show current weather',
  show_forecast: 'Show forecast',
  forecast_type: 'Forecast',
  forecast_count: 'Forecast entries',
  hour_24: '24-hour clock',
  weather_entity: 'Weather beside the clock',
  content: 'Content (Markdown, templates allowed)',
  align: 'Alignment',
  transparent: 'Transparent background',
  show_date: 'Show the date',
  show_seconds: 'Show seconds',
  show_art: 'Show album art',
  show_transport: 'Show transport buttons',
  confirm: 'Ask for a second tap',
  confirm_text: 'Text while waiting for it',
  feedback_ms: 'Hold the tick for (ms)',
  modes: 'Arm buttons',
  sounds: 'Sounds on the panel app',
  background: 'Background (hex)',
  days: 'Days ahead',
  max_events: 'Most events shown',
  colors: 'Colours by title',
  match: 'Title matches (text or regex)',
};

/* A list of objects, drawn by HA's object selector: one row per item with
   add, edit and delete, and a form per item built from `fields`. Keys an
   item carries that are not fields survive the card editor (it only merges
   the form's value over the config) but not the item's own dialog, so every
   documented key is a field. */
function listOf(fields, labelField, descField) {
  const sel = { multiple: true, fields };
  if (labelField) sel.label_field = labelField;
  if (descField) sel.description_field = descField;
  return { object: sel };
}

const NAME_FIELD = { name: { required: true, selector: { text: {} } } };
const PRESET_FIELDS = {
  light: Object.assign({}, NAME_FIELD, {
    brightness_pct: { selector: { number: { min: 1, max: 100, step: 1, mode: 'box' } } },
    color_temp_kelvin: { selector: { number: { min: 1500, max: 7000, step: 50, mode: 'box' } } },
    rgb_color: { selector: { color_rgb: {} } },
    effect: { selector: { text: {} } },
    scene: { selector: { entity: { domain: 'scene' } } },
  }),
  cover: Object.assign({}, NAME_FIELD, {
    position: { required: true, selector: { number: { min: 0, max: 100, step: 1, mode: 'box' } } },
  }),
  climate: Object.assign({}, NAME_FIELD, {
    temperature: { selector: { number: { min: 4, max: 35, step: 0.5, mode: 'box' } } },
    hvac_mode: { selector: { text: {} } },
    preset_mode: { selector: { text: {} } },
  }),
  media: Object.assign({}, NAME_FIELD, {
    source: { selector: { text: {} } },
    media_content_id: { selector: { text: {} } },
    media_content_type: { selector: { text: {} } },
    volume_pct: { selector: { number: { min: 0, max: 100, step: 1, mode: 'box' } } },
  }),
};
const ENTITY_FIELD = { entity: { required: true, selector: { entity: {} } } };

/* The tallest card the GUI will offer. This is a panel height, not a card
   limit: 480 was the Pro 86's whole screen, and a card that filled it was the
   most anyone could ask for. A Pro 120 at its factory density of 240 (dpr 1.5)
   gets a 500x889 page in portrait, so the ceiling moved to cover that. The
   runtime never clamped `height` - it interpolates the number straight into
   --ns-height - so YAML above the old cap already worked and still does; only
   the spinner in the editor stopped short. */
const MAX_CARD_HEIGHT = 900;

/* The options every card takes. The entity row is prepended per card, because
   its picker is filtered to that card's domain. */
const SHARED_SCHEMA = [
  { name: 'title', selector: { text: {} } },
  {
    name: '', type: 'grid', schema: [
      { name: 'icon', selector: { icon: {} } },
      { name: 'height', selector: { number: { min: 60, max: MAX_CARD_HEIGHT, step: 2, mode: 'box' } } },
    ],
  },
  { name: 'accent', selector: { text: {} } },
  {
    name: '', type: 'grid', schema: [
      { name: 'show_presets', selector: { boolean: {} } },
      { name: 'haptics', selector: { boolean: {} } },
      { name: 'live', selector: { boolean: {} } },
      { name: 'swipe_safe', selector: { boolean: {} } },
    ],
  },
  {
    name: '', type: 'grid', schema: [
      {
        name: 'long_press',
        selector: { select: { mode: 'dropdown', options: [
          { value: 'sheet', label: 'Full-screen control' },
          { value: 'none', label: 'Nothing' },
        ] } },
      },
      { name: 'long_press_ms', selector: { number: { min: 200, max: 2000, step: 50, mode: 'box' } } },
      { name: 'step', selector: { number: { min: 1, max: 50, step: 1, mode: 'box' } } },
      { name: 'echo_ms', selector: { number: { min: 0, max: 10000, step: 100, mode: 'box' } } },
      { name: 'drag_travel', selector: { number: { min: 0, max: 1000, step: 10, mode: 'box' } } },
    ],
  },
];

class NsBaseCardEditor extends HTMLElement {
  static get rows() { return SHARED_SCHEMA; }
  static get hasEntityRow() { return true; }
  static get entityRequired() { return true; }
  static get domain() { return null; }
  static get note() { return ''; }

  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this.shadowRoot.innerHTML = `
      <style>
        .note {
          color: var(--secondary-text-color, #8a8a8a);
          font-size: 12px;
          line-height: 1.45;
          padding: 12px 4px 0;
        }
        code { font-size: 12px; }
      </style>
      <ha-form></ha-form>
      <div class="note"></div>
    `;
    this.shadowRoot.querySelector('.note').textContent = this.constructor.note;
    this._form = this.shadowRoot.querySelector('ha-form');
    this._form.computeLabel = (schema) => EDITOR_LABELS[schema.name] || schema.name;
    this._form.addEventListener('value-changed', (e) => this._valueChanged(e));
  }

  setConfig(config) {
    this._config = config || {};
    this._push();
  }

  set hass(hass) {
    this._hass = hass;
    this._form.hass = hass;
  }

  /* rows = the card's own options; the entity row is prepended here because
     only the editor knows whether the picker should be filtered to a domain,
     optional (the clock), or absent entirely (the list cards). */
  get _schema() {
    const c = this.constructor;
    if (!c.hasEntityRow) return c.rows;
    const selector = c.domain ? { entity: { domain: c.domain } } : { entity: {} };
    return [{ name: 'entity', required: c.entityRequired, selector }].concat(c.rows);
  }

  /* `name` was the old spelling of `title`. Show it in the title box so the
     value is not invisible in the GUI; writing back stores `title`. */
  /* Lists that accept a bare entity id (`- sensor.x`) are shown as objects,
     which is what the list control edits; writing back stores objects. */
  _push() {
    const c = this._config;
    this._form.schema = this._schema;
    const data = Object.assign({}, c, { title: c.title || c.name || '' });
    ['entities', 'buttons', 'switches'].forEach((k) => {
      if (Array.isArray(c[k])) {
        data[k] = c[k].map((it) => (typeof it === 'string' ? { entity: it } : it));
      }
    });
    this._form.data = data;
  }

  _valueChanged(e) {
    e.stopPropagation();
    const value = e.detail.value || {};
    // Start from the old config so keys the form does not own - presets above
    // all - survive a trip through the GUI.
    const config = Object.assign({}, this._config, value);
    delete config.name;                       // migrated into title by _push
    Object.keys(config).forEach((k) => {
      if (config[k] === '' || config[k] === undefined || config[k] === null) delete config[k];
    });
    config.type = this._config.type || ('custom:' + this.constructor.cardType);
    this._config = config;
    // Feed the new config straight back into the form. HA normally re-calls
    // setConfig after a config-changed, but not reliably enough to lean on: if
    // the form keeps its first snapshot, the next edit ships that stale copy
    // and silently reverts the field edited before it.
    this._push();
    fireEvent(this, 'config-changed', { config });
  }
}

class NsPanelLightCardEditor extends NsBaseCardEditor {
  static get cardType() { return 'nspanel-light-card'; }
  static get domain() { return 'light'; }
  static get rows() { return LIGHT_SCHEMA; }
}

class NsPanelCoverCardEditor extends NsBaseCardEditor {
  static get cardType() { return 'nspanel-cover-card'; }
  static get domain() { return 'cover'; }
  static get rows() { return COVER_SCHEMA; }
}


/* The read-only cards share these four; everything else is per card. */
const INFO_SCHEMA = [
  { name: 'title', selector: { text: {} } },
  {
    name: '', type: 'grid', schema: [
      { name: 'icon', selector: { icon: {} } },
      { name: 'height', selector: { number: { min: 60, max: MAX_CARD_HEIGHT, step: 2, mode: 'box' } } },
    ],
  },
  { name: 'accent', selector: { text: {} } },
  { name: 'more_info', selector: { boolean: {} } },
];

const SENSOR_SCHEMA = INFO_SCHEMA.concat([
  { name: 'secondary', selector: { entity: {} } },
  {
    name: '', type: 'grid', schema: [
      { name: 'unit', selector: { text: {} } },
      { name: 'decimals', selector: { number: { min: 0, max: 4, step: 1, mode: 'box' } } },
      { name: 'min', selector: { number: { mode: 'box' } } },
      { name: 'max', selector: { number: { mode: 'box' } } },
    ],
  },
  { name: 'bar', selector: { boolean: {} } },
  { name: 'tap_action', selector: { ui_action: { default_action: 'more-info' } } },
  {
    name: 'severity', selector: listOf({
      above: { selector: { number: { mode: 'box' } } },
      below: { selector: { number: { mode: 'box' } } },
      color: { required: true, selector: { text: {} } },
    }, 'color', 'above'),
  },
]);

const SENSORS_SCHEMA = INFO_SCHEMA.concat([
  {
    name: 'entities', selector: listOf(Object.assign({}, ENTITY_FIELD, {
      name: { selector: { text: {} } },
      icon: { selector: { icon: {} } },
      unit: { selector: { text: {} } },
      decimals: { selector: { number: { min: 0, max: 4, step: 1, mode: 'box' } } },
      tap_action: { selector: { ui_action: { default_action: 'more-info' } } },
      state_entity: { selector: { entity: {} } },
      color: { selector: { text: {} } },
    }), 'name', 'entity'),
  },
  { name: 'show_icons', selector: { boolean: {} } },
  { name: 'tap_action', selector: { ui_action: { default_action: 'more-info' } } },
]);

const STATUS_SCHEMA = INFO_SCHEMA.concat([
  {
    name: 'entities', selector: listOf(Object.assign({}, ENTITY_FIELD, {
      name: { selector: { text: {} } },
      icon: { selector: { icon: {} } },
      problem_when: { selector: { text: { multiple: true } } },
      color: { selector: { text: {} } },
      background: { selector: { text: {} } },
      unit: { selector: { text: {} } },
      decimals: { selector: { number: { min: 0, max: 4, step: 1, mode: 'box' } } },
      severity: { selector: listOf({
        above: { selector: { number: { mode: 'box' } } },
        below: { selector: { number: { mode: 'box' } } },
        color: { selector: { text: {} } },
        background: { selector: { text: {} } },
      }, 'color', 'above') },
    }), 'name', 'entity'),
  },
  {
    name: '', type: 'grid', schema: [
      { name: 'only_problems', selector: { boolean: {} } },
      { name: 'columns', selector: { number: { min: 1, max: 3, step: 1, mode: 'box' } } },
    ],
  },
  { name: 'all_clear', selector: { text: {} } },
]);

const WEATHER_SCHEMA = INFO_SCHEMA.concat([
  {
    name: '', type: 'grid', schema: [
      { name: 'show_current', selector: { boolean: {} } },
      { name: 'show_forecast', selector: { boolean: {} } },
    ],
  },
  {
    name: '', type: 'grid', schema: [
      {
        name: 'forecast_type',
        selector: { select: { mode: 'dropdown', options: [
          { value: 'daily', label: 'Daily' },
          { value: 'hourly', label: 'Hourly' },
        ] } },
      },
      { name: 'forecast_count', selector: { number: { min: 1, max: 5, step: 1, mode: 'box' } } },
    ],
  },
  { name: 'show_precipitation', selector: { boolean: {} } },
]);

const CALENDAR_SCHEMA = INFO_SCHEMA.concat([
  {
    name: 'entities', selector: listOf({
      entity: { required: true, selector: { entity: { domain: 'calendar' } } },
      name: { selector: { text: {} } },
      color: { selector: { text: {} } },
    }, 'name', 'entity'),
  },
  {
    name: '', type: 'grid', schema: [
      { name: 'days', selector: { number: { min: 1, max: 62, step: 1, mode: 'box' } } },
      { name: 'max_events', selector: { number: { min: 1, max: 20, step: 1, mode: 'box' } } },
    ],
  },
  { name: 'hour_24', selector: { boolean: {} } },
  {
    name: 'colors', selector: listOf({
      match: { required: true, selector: { text: {} } },
      color: { selector: { text: {} } },
      background: { selector: { text: {} } },
    }, 'match', 'color'),
  },
]);

const CLOCK_SCHEMA = [
  { name: 'title', selector: { text: {} } },
  { name: 'weather_entity', selector: { entity: { domain: 'weather' } } },
  {
    name: '', type: 'grid', schema: [
      { name: 'icon', selector: { icon: {} } },
      { name: 'height', selector: { number: { min: 60, max: MAX_CARD_HEIGHT, step: 2, mode: 'box' } } },
    ],
  },
  { name: 'accent', selector: { text: {} } },
  {
    name: '', type: 'grid', schema: [
      { name: 'hour_24', selector: { boolean: {} } },
      { name: 'show_date', selector: { boolean: {} } },
      { name: 'show_seconds', selector: { boolean: {} } },
      { name: 'more_info', selector: { boolean: {} } },
    ],
  },
];

const MARKDOWN_SCHEMA = [
  { name: 'title', selector: { text: {} } },
  {
    name: '', type: 'grid', schema: [
      { name: 'icon', selector: { icon: {} } },
      { name: 'height', selector: { number: { min: 60, max: MAX_CARD_HEIGHT, step: 2, mode: 'box' } } },
    ],
  },
  { name: 'content', required: true, selector: { template: {} } },
  {
    name: '', type: 'grid', schema: [
      { name: 'align', selector: { select: { mode: 'dropdown', options: [
        { value: 'start', label: 'Left / top' },
        { value: 'center', label: 'Centred' },
      ] } } },
      { name: 'transparent', selector: { boolean: {} } },
    ],
  },
  { name: 'accent', selector: { text: {} } },
  { name: 'more_info', selector: { boolean: {} } },
];

/* The climate card is a control card, so it takes the control options plus a
   range of its own. */
const CLIMATE_SCHEMA = SHARED_SCHEMA.concat([
  { name: 'presets', selector: listOf(PRESET_FIELDS.climate, 'name', 'temperature') },
  {
    name: '', type: 'grid', schema: [
      { name: 'min', selector: { number: { min: 4, max: 35, step: 0.5, mode: 'box' } } },
      { name: 'max', selector: { number: { min: 4, max: 35, step: 0.5, mode: 'box' } } },
    ],
  },
  { name: 'more_info', selector: { boolean: {} } },
]);

/* The light card is the only one whose accent can come from the entity. */
const LIGHT_SCHEMA = SHARED_SCHEMA.concat([
  { name: 'swap_press_actions', selector: { boolean: {} } },
  { name: 'presets', selector: listOf(PRESET_FIELDS.light, 'name', 'brightness_pct') },
  { name: 'follow_color', selector: { boolean: {} } },
]);

const COVER_SCHEMA = SHARED_SCHEMA.concat([
  { name: 'presets', selector: listOf(PRESET_FIELDS.cover, 'name', 'position') },
]);

/* The media card is a control card, minus the options that make no sense for
   one: there are no levels to preset by dragging, and no ± step worth a row. */
const MEDIA_ACTIONS = { select: { mode: 'dropdown', options: [
  { value: 'play_pause', label: 'Play / pause' },
  { value: 'sheet', label: 'Full-screen control' },
  { value: 'more_info', label: "Home Assistant's dialog" },
  { value: 'none', label: 'Nothing' },
] } };

const MEDIA_SCHEMA = SHARED_SCHEMA.map((row) => (
  row.type === 'grid' && row.schema.some((f) => f.name === 'long_press')
    ? Object.assign({}, row, {
      schema: row.schema.map((f) => (
        f.name === 'long_press' ? { name: 'long_press', selector: MEDIA_ACTIONS } : f)),
    })
    : row
)).concat([
  { name: 'presets', selector: listOf(PRESET_FIELDS.media, 'name', 'source') },
  { name: 'tap', selector: MEDIA_ACTIONS },
  {
    name: '', type: 'grid', schema: [
      { name: 'show_art', selector: { boolean: {} } },
      { name: 'show_transport', selector: { boolean: {} } },
      { name: 'more_info', selector: { boolean: {} } },
    ],
  },
]);

/* The button card's entity row is the one-button shorthand; several buttons
   go in the list, which then wins over the entity row. */
const BUTTON_SCHEMA = [
  { name: 'title', selector: { text: {} } },
  {
    name: '', type: 'grid', schema: [
      { name: 'icon', selector: { icon: {} } },
      { name: 'height', selector: { number: { min: 60, max: MAX_CARD_HEIGHT, step: 2, mode: 'box' } } },
    ],
  },
  { name: 'accent', selector: { text: {} } },
  {
    name: 'buttons', selector: listOf({
      entity: { selector: { entity: {} } },
      name: { selector: { text: {} } },
      icon: { selector: { icon: {} } },
      confirm: { selector: { boolean: {} } },
      confirm_text: { selector: { text: {} } },
      service: { selector: { text: {} } },
      data: { selector: { object: {} } },
      state_entity: { selector: { entity: {} } },
      color: { selector: { text: {} } },
      show_name: { selector: { boolean: {} } },
      feedback_ms: { selector: { number: { min: 0, max: 5000, step: 100, mode: 'box' } } },
    }, 'name', 'entity'),
  },
  {
    name: '', type: 'grid', schema: [
      { name: 'columns', selector: { number: { min: 1, max: 3, step: 1, mode: 'box' } } },
      { name: 'feedback_ms', selector: { number: { min: 0, max: 5000, step: 100, mode: 'box' } } },
      { name: 'confirm', selector: { boolean: {} } },
      { name: 'haptics', selector: { boolean: {} } },
      { name: 'more_info', selector: { boolean: {} } },
      { name: 'show_name', selector: { boolean: {} } },
    ],
  },
  { name: 'confirm_text', selector: { text: {} } },
];

/* The pages are whole cards, which no form draws: the object selector with
   no fields is HA's YAML box. */
const CAMERA_SCHEMA = INFO_SCHEMA.concat([
  {
    name: '', type: 'grid', schema: [
      { name: 'interval', selector: { number: { min: 0.2, max: 60, step: 0.1, mode: 'box' } } },
      {
        name: 'fit',
        selector: { select: { mode: 'dropdown', options: [
          { value: 'cover', label: 'Fill the card (crop)' },
          { value: 'contain', label: 'Whole picture' },
        ] } },
      },
      { name: 'show_name', selector: { boolean: {} } },
    ],
  },
]);

const SWIPE_SCHEMA = [
  {
    name: '', type: 'grid', schema: [
      { name: 'dots', selector: { boolean: {} } },
      { name: 'start', selector: { number: { min: 0, max: 20, step: 1, mode: 'box' } } },
      { name: 'card_spacing', selector: { number: { min: 0, max: 60, step: 2, mode: 'box' } } },
    ],
  },
  { name: 'cards', selector: { object: {} } },
];

const SWITCH_SCHEMA = [
  { name: 'swap_press_actions', selector: { boolean: {} } },
  { name: 'detail_entity', selector: { entity: {} } },
  { name: 'title', selector: { text: {} } },
  {
    name: '', type: 'grid', schema: [
      { name: 'icon', selector: { icon: {} } },
      { name: 'height', selector: { number: { min: 60, max: MAX_CARD_HEIGHT, step: 2, mode: 'box' } } },
    ],
  },
  { name: 'accent', selector: { text: {} } },
  {
    name: 'switches', selector: listOf({
      entity: { required: true, selector: { entity: { domain: SWITCH_DOMAINS } } },
      detail_entity: { selector: { entity: {} } },
      swap_press_actions: { selector: { boolean: {} } },
      name: { selector: { text: {} } },
      icon: { selector: { icon: {} } },
      show_name: { selector: { boolean: {} } },
      show_state: { selector: { boolean: {} } },
    }, 'name', 'entity'),
  },
  {
    name: '', type: 'grid', schema: [
      { name: 'columns', selector: { number: { min: 1, max: 3, step: 1, mode: 'box' } } },
      { name: 'echo_ms', selector: { number: { min: 0, max: 5000, step: 100, mode: 'box' } } },
      { name: 'haptics', selector: { boolean: {} } },
      { name: 'more_info', selector: { boolean: {} } },
      { name: 'show_name', selector: { boolean: {} } },
      { name: 'show_state', selector: { boolean: {} } },
    ],
  },
  {
    name: '', type: 'grid', schema: [
      { name: 'on_text', selector: { text: {} } },
      { name: 'off_text', selector: { text: {} } },
    ],
  },
];

const ALARM_SCHEMA = [
  { name: 'title', selector: { text: {} } },
  {
    name: '', type: 'grid', schema: [
      { name: 'icon', selector: { icon: {} } },
      { name: 'height', selector: { number: { min: 60, max: MAX_CARD_HEIGHT, step: 2, mode: 'box' } } },
    ],
  },
  { name: 'accent', selector: { text: {} } },
  {
    name: 'modes', selector: {
      select: {
        multiple: true, mode: 'list',
        // the editor stays English; m[1] is an I18N key now
        options: ALARM_MODES.map((m) => ({ value: m[0], label: tr('en', m[1]) })),
      },
    },
  },
  {
    name: '', type: 'grid', schema: [
      { name: 'sounds', selector: { boolean: {} } },
      { name: 'haptics', selector: { boolean: {} } },
      { name: 'more_info', selector: { boolean: {} } },
    ],
  },
];

const LIST_NOTE = '';

class NsPanelClimateCardEditor extends NsBaseCardEditor {
  static get cardType() { return 'nspanel-climate-card'; }
  static get domain() { return 'climate'; }
  static get rows() { return CLIMATE_SCHEMA; }
}

class NsPanelMediaCardEditor extends NsBaseCardEditor {
  static get cardType() { return 'nspanel-media-card'; }
  static get domain() { return 'media_player'; }
  static get rows() { return MEDIA_SCHEMA; }
  static get note() {
    return 'Presets are favourites: a source to select, or a media id to play.';
  }
}

class NsPanelSwitchCardEditor extends NsBaseCardEditor {
  static get cardType() { return 'nspanel-switch-card'; }
  static get entityRequired() { return false; }
  static get domain() { return SWITCH_DOMAINS; }
  static get rows() { return SWITCH_SCHEMA; }
  static get note() {
    return 'One switch: pick the entity. Several: add them under Switches, which then wins.';
  }
}

class NsPanelCameraCardEditor extends NsBaseCardEditor {
  static get cardType() { return 'nspanel-camera-card'; }
  static get domain() { return 'camera'; }
  static get rows() { return CAMERA_SCHEMA; }
  static get note() {
    return 'A still, refreshed while the card is on screen and never otherwise. ' +
      'Tap opens the live view in Home Assistant.';
  }
}

class NsPanelSwipeCardEditor extends NsBaseCardEditor {
  static get cardType() { return 'nspanel-swipe-card'; }
  static get hasEntityRow() { return false; }
  static get rows() { return SWIPE_SCHEMA; }
  static get note() {
    return 'Each page is one card, usually a vertical-stack of nspanel cards that adds up to ' +
      'the panel height. The native app reads the same list as its pages.';
  }
}

class NsPanelButtonCardEditor extends NsBaseCardEditor {
  static get cardType() { return 'nspanel-button-card'; }
  static get entityRequired() { return false; }
  static get rows() { return BUTTON_SCHEMA; }
  static get note() {
    return 'One entity here is the single-button shorthand. For several buttons use ' +
      'a `buttons:` list in YAML - the GUI leaves it alone.';
  }
}

class NsPanelAlarmCardEditor extends NsBaseCardEditor {
  static get cardType() { return 'nspanel-alarm-card'; }
  static get domain() { return 'alarm_control_panel'; }
  static get rows() { return ALARM_SCHEMA; }
  static get note() {
    return 'A mode the alarm does not support is hidden even if ticked. Sounds and ' +
      'haptics only do something in the native panel app.';
  }
}

class NsPanelSensorCardEditor extends NsBaseCardEditor {
  static get cardType() { return 'nspanel-sensor-card'; }
  static get rows() { return SENSOR_SCHEMA; }
  static get note() { return 'Severity colours: the last one whose "above" the value passes wins.'; }
}

class NsPanelSensorsCardEditor extends NsBaseCardEditor {
  static get cardType() { return 'nspanel-sensors-card'; }
  static get hasEntityRow() { return false; }
  static get rows() { return SENSORS_SCHEMA; }
  static get note() { return LIST_NOTE; }
}

class NsPanelStatusCardEditor extends NsBaseCardEditor {
  static get cardType() { return 'nspanel-status-card'; }
  static get hasEntityRow() { return false; }
  static get rows() { return STATUS_SCHEMA; }
  static get note() { return LIST_NOTE; }
}

class NsPanelWeatherCardEditor extends NsBaseCardEditor {
  static get cardType() { return 'nspanel-weather-card'; }
  static get domain() { return 'weather'; }
  static get rows() { return WEATHER_SCHEMA; }
  static get note() {
    return 'The forecast comes from Home Assistant on its own subscription; ' +
      'turn it off above if the entity has none.';
  }
}

class NsPanelCalendarCardEditor extends NsBaseCardEditor {
  static get cardType() { return 'nspanel-calendar-card'; }
  static get hasEntityRow() { return false; }
  static get rows() { return CALENDAR_SCHEMA; }
  static get note() {
    return 'Colours: the first rule whose text is found in an event’s title wins ' +
      '(case is ignored, and a regex works too). Its colour paints the title and ' +
      'the stripe; a calendar’s own colour only paints the stripe.';
  }
}

class NsPanelMarkdownCardEditor extends NsBaseCardEditor {
  static get cardType() { return 'nspanel-markdown-card'; }
  static get hasEntityRow() { return false; }
  static get rows() { return MARKDOWN_SCHEMA; }
  static get note() {
    return 'Content is Markdown and may contain Home Assistant templates; HA renders ' +
      'them and sends the text again when an entity it reads changes.';
  }
}

class NsPanelClockCardEditor extends NsBaseCardEditor {
  static get cardType() { return 'nspanel-clock-card'; }
  static get entityRequired() { return false; }
  static get rows() { return CLOCK_SCHEMA; }
  static get note() {
    return 'The entity is optional: pick a calendar or sensor to print a line ' +
      'under the clock, or leave it empty for just the time.';
  }
}

/* ================================================================== *
 * Camera card - a doorbell, a driveway, on the wall
 *
 * Not video. A still from Home Assistant's camera proxy, asked for at the
 * card's own size and replaced about once a second, and only while the
 * card is actually on screen: an IntersectionObserver starts and stops it,
 * so a camera on page three costs nothing while page one is showing. That
 * is what this hardware can afford - no decoder, no stream held open - and
 * it works for every camera HA has, whatever it speaks upstream. The next
 * picture is requested when the last one has arrived, so a slow network
 * slows the pictures down rather than piling requests up.
 * ================================================================== */

const CAMERA_CSS = `
.cam {
  position: absolute; inset: 0;
  width: 100%; height: 100%;
  object-fit: cover;
  background: #000;
}
.cam.contain { object-fit: contain; }
.cscrim {
  position: absolute; left: 0; right: 0; bottom: 0; height: 72px;
  background: linear-gradient(to top, rgba(0,0,0,.55), rgba(0,0,0,0));
  pointer-events: none;
}
.cl {
  position: absolute; left: 20px; right: 20px; bottom: 14px;
  font-size: 18px; font-weight: 600; letter-spacing: -0.01em;
  color: #fff; text-shadow: 0 1px 4px rgba(0,0,0,.6);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  pointer-events: none;
}
.cempty {
  position: absolute; inset: 0;
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 8px; color: var(--ns-muted); font-size: 15px;
}
.cempty ha-icon { --mdc-icon-size: 44px; }
`;

class NsPanelCameraCard extends NsInfoCard {
  static get cardType() { return 'nspanel-camera-card'; }
  static get extraCss() { return CAMERA_CSS; }
  static get accent() { return '#7cc4ff'; }
  static get defaultOptions() { return { interval: 1, fit: 'cover', show_name: true }; }

  static getStubConfig(hass) {
    const found = hass && hass.states
      ? Object.keys(hass.states).find((e) => e.indexOf('camera.') === 0)
      : null;
    return { entity: found || 'camera.example', height: 300 };
  }

  _build() {
    if (this._built || !this._config) return;
    this._built = true;
    this.shadowRoot.innerHTML = `
      ${this._shell()}
        <div class="cempty"><ha-icon icon="mdi:cctv"></ha-icon><div class="ct"></div></div>
        <img class="cam ${this._config.fit === 'contain' ? 'contain' : ''}" alt="" hidden>
        <div class="cscrim" hidden></div>
        <div class="cl" hidden></div>
      </div>
    `;
    this._card = this.shadowRoot.querySelector('.card');
    this._img = this.shadowRoot.querySelector('.cam');
    this._elEmpty = this.shadowRoot.querySelector('.cempty');
    this._elEmptyText = this.shadowRoot.querySelector('.ct');
    this._elScrim = this.shadowRoot.querySelector('.cscrim');
    this._elLabel = this.shadowRoot.querySelector('.cl');
    this._bindMoreInfo(this._card);
    this._img.addEventListener('load', () => {
      this._fails = 0;
      this._img.hidden = false;
      this._elEmpty.hidden = true;
      this._again(this._intervalMs());
    });
    this._img.addEventListener('error', () => {
      this._fails = (this._fails || 0) + 1;
      if (this._fails >= 3) { this._img.hidden = true; this._elEmpty.hidden = false; }
      this._again(Math.max(3000, this._intervalMs()));
    });
    this._watch();
  }

  connectedCallback() {
    super.connectedCallback();
    this._watch();
  }

  _teardown() {
    if (this._timer) { clearTimeout(this._timer); this._timer = null; }
    if (this._io) { this._io.disconnect(); this._io = null; }
    this._visible = false;
    this._waiting = false;
  }

  _intervalMs() { return Math.round(clamp(Number(this._config.interval) || 1, 0.2, 3600) * 1000); }

  /* On screen is the only time this card asks for anything. */
  _watch() {
    if (this._io || !this._built || !this.isConnected) return;
    if (typeof IntersectionObserver === 'undefined') { this._visible = true; this._poll(); return; }
    this._io = new IntersectionObserver((entries) => {
      const now = entries[entries.length - 1].isIntersecting;
      if (now === this._visible) return;
      this._visible = now;
      if (now) this._poll();
      else if (this._timer) { clearTimeout(this._timer); this._timer = null; }
    }, { threshold: 0.2 });
    this._io.observe(this);
  }

  _again(ms) {
    this._waiting = false;
    if (this._timer) clearTimeout(this._timer);
    this._timer = setTimeout(() => { this._timer = null; this._poll(); }, ms);
  }

  _poll() {
    if (!this._visible || !this.isConnected || this._waiting || !this._img) return;
    if (document.hidden) { this._again(1000); return; }
    const s = this._stateObj;
    if (!s || s.state === 'unavailable') { this._again(3000); return; }
    const a = s.attributes || {};
    let url;
    if (a.entity_picture && String(a.entity_picture).indexOf('data:') === 0) {
      url = a.entity_picture; // the preview bench; a real camera never has one
    } else {
      // at the card's own size: HA scales the still, so a 4 MP camera does not
      // send 1.5 MB to a 480 px panel every second
      const dpr = window.devicePixelRatio || 1;
      const w = Math.max(160, Math.round(this.clientWidth * dpr));
      const h = Math.max(120, Math.round(this.clientHeight * dpr));
      // entity_picture is HA's own URL for the still, relative to the HA the
      // page came from - camera_proxy with the camera's short-lived access
      // token, the same URL HA's picture cards use. Taken as it is rather than
      // put together here, so no credential is assembled into a request by
      // this card, and it cannot point anywhere but this HA (#18).
      const pic = String(a.entity_picture || '');
      if (pic.indexOf('/api/camera_proxy') !== 0) { this._again(3000); return; }
      url = pic + (pic.indexOf('?') < 0 ? '?' : '&') +
        'width=' + w + '&height=' + h + '&t=' + Date.now();
    }
    this._waiting = true;
    if (this._img.src === url) { this._again(this._intervalMs()); return; }
    this._img.src = url;
  }

  _render() {
    if (!this._elLabel) return;
    const s = this._stateObj;
    const gone = !s || s.state === 'unavailable';
    const show = !!this._config.show_name;
    this._elLabel.hidden = !show;
    this._elScrim.hidden = !show || this._img.hidden;
    this._elLabel.textContent = this._title();
    this._elEmptyText.textContent = this._t(gone ? 'cameraUnavailable' : 'loading');
    // the first hass is when the camera's token arrives
    if (this._visible && !this._waiting && !this._timer) this._poll();
  }
}

/* ================================================================== *
 * Swipe card - pages side by side, a finger moves between them
 *
 * The panel's own pager, so a dashboard needs nothing from HACS but this
 * bundle. Deliberately not a JS gesture: the cards declare touch-action
 * pan-x and release horizontal-first drags, so a native scroll-snap
 * container picks them up and the browser pans on the compositor - no
 * script runs during a swipe. The native app reads the same card as its
 * list of pages. `simple-swipe-card` configs keep working: the app treats
 * any *swipe-card the same, and this card understands show_pagination.
 * ================================================================== */

const SWIPE_CSS = `
:host { display: block; }
/* .dots sets display: flex, and a class rule outranks the UA sheet's
   [hidden] { display: none } - without this, dots: false leaves the dots on
   screen. The same rule lives in BASE_CSS for the other cards' shadows. */
[hidden] { display: none !important; }
.wrap { position: relative; }
.swipe {
  display: flex;
  overflow-x: auto;
  overflow-y: hidden;
  scroll-snap-type: x mandatory;
  overscroll-behavior-x: contain;
  -webkit-overflow-scrolling: touch;
  scrollbar-width: none;
  gap: var(--ns-swipe-gap, 12px);
}
.swipe::-webkit-scrollbar { display: none; }
.page {
  flex: 0 0 100%;
  width: 100%;
  min-width: 0;
  box-sizing: border-box;
  scroll-snap-align: start;
  scroll-snap-stop: always;
}
.wrap.paged .page { padding-bottom: 22px; }
.dots {
  position: absolute;
  left: 0; right: 0; bottom: 6px;
  display: flex;
  justify-content: center;
  gap: 7px;
  pointer-events: none;
}
.dot {
  width: 7px; height: 7px;
  border-radius: 50%;
  background: rgba(255,255,255,.22);
  /* opacity and transform only - the budget applies here too */
  transition: opacity .15s linear, transform .15s ease-out;
}
.dot.on { background: #f2f4f7; transform: scale(1.15); }
.err { padding: 12px; color: #f87171; font: 13px/1.4 sans-serif; }
`;

class NsPanelSwipeCard extends HTMLElement {
  static get cardType() { return 'nspanel-swipe-card'; }
  static getConfigElement() { return document.createElement('nspanel-swipe-card-editor'); }
  static getStubConfig() { return { cards: [], dots: true }; }
  static get defaultOptions() { return { cards: [], dots: true, start: 0, card_spacing: 12 }; }

  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this._children = [];
  }

  setConfig(config) {
    if (config && config.cards !== undefined && !Array.isArray(config.cards)) {
      throw new Error('nspanel-swipe-card: "cards" is the list of pages');
    }
    const c = Object.assign({}, NsPanelSwipeCard.defaultOptions, config || {});
    if (!Array.isArray(c.cards)) c.cards = [];
    // simple-swipe-card's spelling, so a dashboard moves over by changing one word
    if (config.show_pagination === false) c.dots = false;
    c.start = Math.max(0, Math.round(Number(c.start) || 0));
    c.card_spacing = Math.max(0, Number(c.card_spacing) || 0);
    this._config = c;
    this._build();
  }

  set hass(hass) {
    this._hass = hass;
    this._children.forEach((el) => { el.hass = hass; });
  }

  get hass() { return this._hass; }

  /* The tallest page; HA asks before the children exist, so guess roomy. */
  getCardSize() {
    let max = 0;
    this._children.forEach((el) => {
      const n = typeof el.getCardSize === 'function' ? el.getCardSize() : 0;
      if (typeof n === 'number' && n > max) max = n;
    });
    return max || 8;
  }

  getLayoutOptions() { return { grid_columns: 'full', grid_rows: 'auto' }; }

  /* Outside Home Assistant (the bench) there are no card helpers; our own
     elements can still be made directly. */
  static _bare(child) {
    const tag = String(child.type || '').replace(/^custom:/, '');
    if (!customElements.get(tag)) throw new Error(`${tag}: not available outside Home Assistant`);
    const el = document.createElement(tag);
    el.setConfig(child);
    return el;
  }

  async _build() {
    const cfg = this._config;
    const show = cfg.dots && cfg.cards.length > 1;
    this.shadowRoot.innerHTML = `
      <style>${SWIPE_CSS}</style>
      <div class="wrap ${show ? 'paged' : ''}">
        <div class="swipe" style="--ns-swipe-gap:${cfg.card_spacing}px"></div>
        <div class="dots" ${show ? '' : 'hidden'}></div>
      </div>
    `;
    const swipe = this.shadowRoot.querySelector('.swipe');
    const dots = this.shadowRoot.querySelector('.dots');
    const helpers = window.loadCardHelpers ? await window.loadCardHelpers() : null;
    if (this._config !== cfg) return; // reconfigured while the helpers loaded
    this._children = cfg.cards.map((child) => {
      const page = document.createElement('div');
      page.className = 'page';
      let el;
      try {
        el = helpers ? helpers.createCardElement(child) : NsPanelSwipeCard._bare(child);
      } catch (e) {
        el = document.createElement('div');
        el.className = 'err';
        el.textContent = String(e && e.message || e);
      }
      if (this._hass) el.hass = this._hass;
      page.appendChild(el);
      swipe.appendChild(page);
      const dot = document.createElement('div');
      dot.className = 'dot';
      dots.appendChild(dot);
      return el;
    });

    let shown = -1;
    const mark = (i) => {
      if (i === shown) return;
      shown = i;
      const all = dots.children;
      for (let n = 0; n < all.length; n++) all[n].classList.toggle('on', n === i);
    };
    const stride = () => (swipe.clientWidth || 1) + cfg.card_spacing;
    let queued = false;
    swipe.addEventListener('scroll', () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        mark(Math.round(swipe.scrollLeft / stride()));
      });
    }, { passive: true });
    mark(0);
    if (cfg.start > 0) {
      requestAnimationFrame(() => {
        swipe.scrollLeft = Math.min(cfg.start, cfg.cards.length - 1) * stride();
      });
    }
  }
}

/* ================================================================== *
 * Screensaver config card
 *
 * Not a card: a place in the dashboard to configure the native app's
 * screensaver (after, image_url, clock, proximity wake - see the app's
 * README). The app reads it out of the Lovelace config and drops it from
 * the pages. In a browser it renders nothing at all; it exists here so
 * Lovelace does not show "custom element doesn't exist" where it sits.
 * ================================================================== */

class NsPanelScreensaverCard extends HTMLElement {
  static getStubConfig() { return { after: 300 }; }
  setConfig(c) { this._config = c || {}; }
  set hass(h) { this._hass = h; }
  getCardSize() { return 0; }
  getLayoutOptions() { return { grid_rows: 0, grid_columns: 'full' }; }
  connectedCallback() { this.style.display = 'none'; }
}

/* ================================================================== *
 * registration
 * ================================================================== */

customElements.define('nspanel-light-card', NsPanelLightCard);
customElements.define('nspanel-cover-card', NsPanelCoverCard);
customElements.define('nspanel-probe-card', NsPanelProbeCard);
customElements.define('nspanel-climate-card', NsPanelClimateCard);
customElements.define('nspanel-media-card', NsPanelMediaCard);
customElements.define('nspanel-button-card', NsPanelButtonCard);
customElements.define('nspanel-switch-card', NsPanelSwitchCard);
customElements.define('nspanel-alarm-card', NsPanelAlarmCard);
customElements.define('nspanel-sensor-card', NsPanelSensorCard);
customElements.define('nspanel-sensors-card', NsPanelSensorsCard);
customElements.define('nspanel-status-card', NsPanelStatusCard);
customElements.define('nspanel-weather-card', NsPanelWeatherCard);
customElements.define('nspanel-clock-card', NsPanelClockCard);
customElements.define('nspanel-calendar-card', NsPanelCalendarCard);
customElements.define('nspanel-markdown-card', NsPanelMarkdownCard);
customElements.define('nspanel-swipe-card', NsPanelSwipeCard);
customElements.define('nspanel-camera-card', NsPanelCameraCard);
customElements.define('nspanel-screensaver', NsPanelScreensaverCard);

customElements.define('nspanel-light-card-editor', NsPanelLightCardEditor);
customElements.define('nspanel-cover-card-editor', NsPanelCoverCardEditor);
customElements.define('nspanel-climate-card-editor', NsPanelClimateCardEditor);
customElements.define('nspanel-media-card-editor', NsPanelMediaCardEditor);
customElements.define('nspanel-button-card-editor', NsPanelButtonCardEditor);
customElements.define('nspanel-switch-card-editor', NsPanelSwitchCardEditor);
customElements.define('nspanel-swipe-card-editor', NsPanelSwipeCardEditor);
customElements.define('nspanel-camera-card-editor', NsPanelCameraCardEditor);
customElements.define('nspanel-alarm-card-editor', NsPanelAlarmCardEditor);
customElements.define('nspanel-sensor-card-editor', NsPanelSensorCardEditor);
customElements.define('nspanel-sensors-card-editor', NsPanelSensorsCardEditor);
customElements.define('nspanel-status-card-editor', NsPanelStatusCardEditor);
customElements.define('nspanel-weather-card-editor', NsPanelWeatherCardEditor);
customElements.define('nspanel-clock-card-editor', NsPanelClockCardEditor);
customElements.define('nspanel-calendar-card-editor', NsPanelCalendarCardEditor);
customElements.define('nspanel-markdown-card-editor', NsPanelMarkdownCardEditor);

window.customCards = window.customCards || [];
window.customCards.push(
  {
    type: 'nspanel-light-card',
    name: 'NSPanel Light',
    description: 'Big-touch light control for the NSPanel Pro 86. Drag to dim, long-press for more.',
    preview: true,
  },
  {
    type: 'nspanel-cover-card',
    name: 'NSPanel Cover',
    description: 'Big-touch blind and cover control for the NSPanel Pro 86.',
    preview: true,
  },
  {
    type: 'nspanel-climate-card',
    name: 'NSPanel Climate',
    description: 'Thermostat for the NSPanel Pro 86. Drag to set the target, long-press for modes.',
    preview: true,
  },
  {
    type: 'nspanel-media-card',
    name: 'NSPanel Media',
    description: 'Media player for the NSPanel Pro 86. Drag for volume, tap to play or pause.',
    preview: true,
  },
  {
    type: 'nspanel-button-card',
    name: 'NSPanel Button',
    description: 'Scenes, scripts and automations. Big targets, and it tells you the tap landed.',
    preview: true,
  },
  {
    type: 'nspanel-camera-card',
    name: 'NSPanel Camera',
    description: 'A camera as a still that refreshes only while it is on screen. Made for a doorbell page.',
    preview: true,
  },
  {
    type: 'nspanel-swipe-card',
    name: 'NSPanel Swipe',
    description: 'Pages side by side, swiped. The panel\'s own pager; the app reads it as its pages.',
    preview: false,
  },
  {
    type: 'nspanel-switch-card',
    name: 'NSPanel Switch',
    description: 'Switches, input booleans, fans: on or off, lit while on, echoed at the tap.',
    preview: true,
  },
  {
    type: 'nspanel-alarm-card',
    name: 'NSPanel Alarm',
    description: 'Arm and disarm, with a keypad when the alarm wants a code.',
    preview: true,
  },
  {
    type: 'nspanel-sensor-card',
    name: 'NSPanel Sensor',
    description: 'One reading, large enough to read from across the room.',
    preview: true,
  },
  {
    type: 'nspanel-sensors-card',
    name: 'NSPanel Sensors',
    description: 'Two to four readings side by side, for a panel page that has to earn its space.',
    preview: true,
  },
  {
    type: 'nspanel-status-card',
    name: 'NSPanel Status',
    description: 'Doors, windows, locks: quiet when all is well, loud when it is not.',
    preview: true,
  },
  {
    type: 'nspanel-weather-card',
    name: 'NSPanel Weather',
    description: 'Current conditions and a short forecast, sized for the panel.',
    preview: true,
  },
  {
    type: 'nspanel-clock-card',
    name: 'NSPanel Clock',
    description: 'Time, date and an optional line from any entity. For the page a panel idles on.',
    preview: true,
  },
  {
    type: 'nspanel-calendar-card',
    name: 'NSPanel Calendar',
    description: 'What is coming up: bin days, birthdays, appointments, coloured by title.',
    preview: true,
  },
  {
    type: 'nspanel-markdown-card',
    name: 'NSPanel Markdown',
    description: 'Your own text in Markdown, with Home Assistant templates rendered by HA.',
    preview: true,
  },
  {
    type: 'nspanel-screensaver',
    name: 'NSPanel Screensaver',
    description: 'Configures the native NSPanel app\'s screensaver. Renders nothing in a browser.',
    preview: false,
  },
  {
    type: 'nspanel-probe-card',
    name: 'NSPanel Probe',
    description: 'Diagnostics: viewport, WebView version and CSS feature support, read off the panel.',
    preview: true,
  }
);

window.NsPanelCards = {
  version: NSPANEL_VERSION,
  /* Set to an element to mount the full-screen sheet inside it instead of on
     document.body. Used by the preview bench to keep the sheet inside the
     simulated panel; also handy inside a kiosk shell. */
  sheetHost: null,
  NsPanelLightCard,
  NsPanelCoverCard,
  NsPanelProbeCard,
  NsPanelClimateCard,
  NsPanelMediaCard,
  NsPanelButtonCard,
  NsPanelSwitchCard,
  NsPanelSwipeCard,
  NsPanelCameraCard,
  NsPanelAlarmCard,
  NsPanelSensorCard,
  NsPanelSensorsCard,
  NsPanelStatusCard,
  NsPanelWeatherCard,
  NsPanelClockCard,
  NsPanelMarkdownCard,
  NsPanelCalendarCard,
  NsInfoCard,
  NsPanelLightCardEditor,
  NsPanelCoverCardEditor,
  NsPanelClimateCardEditor,
  NsPanelMediaCardEditor,
  NsPanelButtonCardEditor,
  NsPanelSwitchCardEditor,
  NsPanelSwipeCardEditor,
  NsPanelCameraCardEditor,
  NsPanelAlarmCardEditor,
  NsPanelSensorCardEditor,
  NsPanelSensorsCardEditor,
  NsPanelStatusCardEditor,
  NsPanelWeatherCardEditor,
  NsPanelClockCardEditor,
  NsPanelMarkdownCardEditor,
  NsPanelCalendarCardEditor,
  NsSheet,
};
