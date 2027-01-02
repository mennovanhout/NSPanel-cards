# NSPanel Cards

[![Buy me a coffee](https://img.shields.io/badge/Buy%20me%20a%20coffee-donate-ffdd00?style=for-the-badge&logo=buymeacoffee&logoColor=black)](https://bunq.me/mennovanhout)

Lovelace cards built for one specific piece of hardware: the **Sonoff NSPanel Pro**, in both
sizes — the 3.95″ 480×480 square **Pro 86**, and the 4.7″ 750×1334 **Pro 120**.

Whichever one you have, it is a quad-core Cortex-A35 Rockchip (PX30 on the 86, RK3326S on the
120) with 2 GB of RAM and a Mali-G31, behind Android 8.1. That is 2018-class silicon. The
usual card packs are built for phones, and on this hardware their sliders lag, their hitboxes
are small and their text is tiny. Everything here is shaped by the constraint.

The two panels differ in shape, not in what they can afford to run, so the cards are the same
on both. What changes is how you lay them out — see
[Sizing for your panel](#sizing-for-your-panel).

<table>
<tr>
<td><img src="docs/images/light.png" alt="Two light cards on a 480x480 panel: a dimmed dining light at 68% with preset buttons, and an off kitchen light" width="320"></td>
<td><img src="docs/images/climate.png" alt="A climate card showing a 21.5 degree target with Eco, Day and Warm presets, above a three-reading sensor strip" width="320"></td>
<td><img src="docs/images/status.png" alt="A status card: six tiles for doors, windows, a leak sensor, a lock and the garage, with the open back door highlighted" width="320"></td>
</tr>
<tr>
<td align="center"><sub>Lights</sub></td>
<td align="center"><sub>Climate</sub></td>
<td align="center"><sub>Status</sub></td>
</tr>
</table>

<sub>Rendered from `dist/nspanel-cards.js` at the panel's own 480×480, by
[`dev/bench.html`](dev/bench.html) — not mockups.</sub>

**New here?** The step-by-step, from an empty Home Assistant to a working panel and on to
the next one, is the [tutorial in the app repo](https://github.com/mennovanhout/nspanelpro-flutter/blob/main/TUTORIAL.md).
It starts with installing these cards.

## Cards

**Controls** — drag to set, tap to act, long-press for the full-screen surface:

| Card | What it does |
| --- | --- |
| `custom:nspanel-light-card` | Brightness. Drag anywhere, tap to toggle, long-press for the full-screen control. The fill takes the bulb's own colour. |
| `custom:nspanel-cover-card` | Blind/cover position. Same gestures; a tap while it is moving **stops** it. |
| `custom:nspanel-climate-card` | Target temperature. Drag to set it, long-press for HVAC modes. Tap opens more-info rather than toggling — turning the heating off by brushing past the panel is a bad afternoon. |
| `custom:nspanel-media-card` | Media player. Drag for volume, tap to play/pause, transport buttons on the face. |

**Actions** — fire and forget:

| Card | What it does |
| --- | --- |
| `custom:nspanel-button-card` | Scenes, scripts, automations. One big button, or up to six in a 1–3 column grid. Tells you the tap landed, and can ask twice before doing something drastic. |
| `custom:nspanel-camera-card` | A camera on the wall: a still at the card's own size, refreshed about once a second, and only while its page is on screen. Made for a doorbell page. |
| `custom:nspanel-swipe-card` | Pages side by side, swiped, with dots. The panel's own pager, so nothing else from HACS is needed; the native app reads it as its list of pages. |
| `custom:nspanel-switch-card` | Switches, input booleans, fans: the same grid, but each tile reflects its entity — lit while on — and a tap turns it the other way, echoed at once. |
| `custom:nspanel-alarm-card` | Arm and disarm an alarm. A button per mode, one Disarm when it is set, and a full-screen keypad when the alarm wants a code. |

**Information** — read-only, tap opens Home Assistant's own more-info dialog:

| Card | What it does |
| --- | --- |
| `custom:nspanel-sensor-card` | One reading, at 64px. Optional range bar and severity colours. |
| `custom:nspanel-sensors-card` | Two to four readings side by side, for a page that has to earn its space. |
| `custom:nspanel-status-card` | Doors, windows, locks, leaks. Quiet when all is well; with `only_problems` the usual state of the card is empty. |
| `custom:nspanel-weather-card` | Current conditions and a short forecast. |
| `custom:nspanel-clock-card` | Time, date, and an optional line from any entity. For the page a panel idles on. |
| `custom:nspanel-calendar-card` | What is coming up from one or more calendars — bin days, birthdays — with colours picked by the event's title. |
| `custom:nspanel-markdown-card` | Your own text in Markdown, with Home Assistant templates rendered by HA. |
| `custom:nspanel-probe-card` | Diagnostics. Prints viewport, devicePixelRatio, WebView version and CSS feature support, read straight off the glass. |

## Gestures

| | |
| --- | --- |
| **Tap** | Toggle. On a moving cover, stop. |
| **Drag up / down** | Adjust, relative to the current value. The full card height is the full range. |
| **Long-press** (500 ms) | Full-screen control: a tall slider you drag or tap anywhere on, the value in large type, one − / + button, and the presets and actions as big buttons. A big round close button at the top; tapping anywhere on the title strip closes it too, and it closes itself after 30 seconds untouched. |
| **Drag sideways** | Released back to the page, so a swipe card still changes page. |

<img src="docs/images/sheet.png" alt="The long-press control: a tall amber slider at 68% on the left; on the right 68% in large type, a minus and plus button, and Low, Dinner, Full and Turn off as tiles; a round close button top right" width="300">

Gestures apply to the control cards. The information cards are read-only: a tap opens HA's
more-info dialog, which is where history and settings already live. The sensor and sensors
cards also take HA's own [`tap_action`](#a-tap-that-does-something-else), for a reading that
doubles as the switch for what it measures.

## Language

The cards speak the language of the Home Assistant user looking at them (Profile →
Language): **English**, **Nederlands**, **Deutsch** or **Čeština**. Regional variants count as the base
language (`nl-BE` is Dutch, `de-AT` German); any other language falls back to English. That
covers everything the cards draw themselves — states, buttons, the long-press sheet, the
keypad, weather conditions, day and month names, the clock's date — and the default preset
names (`Low`/`Mid`/`Full`, `Open`/`Half`/`Shut`, `Eco`/`Day`/`Warm`). Anything you write in
the config (a `title`, a preset `name`, `on_text`, …) is shown exactly as written. The
visual editor stays in English. The native app uses the same words. The standalone
[kiosk page](#running-it-without-the-home-assistant-frontend) does not ask Home Assistant for
a language, so it is always English.

## Why it isn't laggy

- **No service calls during a drag.** The card moves a block with `translate3d` and the CSS
  transition switched off, so the fill tracks your finger on the compositor. One call goes out
  when you let go. (`live: true` if you want throttled mid-drag updates.)
- **State can't yank the value back.** After a change the card ignores incoming state for
  `echo_ms` (1.5 s), so a slow round-trip can't make the slider jump backwards under your hand.
- **`hass` updates are diffed to one entity.** Home Assistant hands every card a fresh `hass`
  object whenever anything in the house changes; these cards compare the single state object
  they care about and return immediately otherwise.
- **Nothing expensive is animated.** Only `transform` and `opacity`. No `backdrop-filter`, no
  animated shadows, no continuous animation — the classic Mali-G31 killers.
- **The DOM is built once.** Updates touch custom properties and `textContent`, never `innerHTML`.
- **No framework, no dependencies.** Plain custom elements. The whole bundle is one file.

Browser baseline is **Chromium 108**, the minimum the HA Companion app needs on Android 8.1.
That rules out `color-mix()` and CSS nesting; neither is used.

## Install

### HACS (custom repository)

1. HACS → ⋮ → **Custom repositories**
2. URL: `https://github.com/mennovanhout/nspanel-cards`, category **Dashboard**
3. Install, then add the resource if HACS doesn't:
   `/hacsfiles/nspanel-cards/nspanel-cards.js`, type **JavaScript module**

### Manual

1. Copy `dist/nspanel-cards.js` to `/config/www/nspanel-cards.js`
2. Settings → Dashboards → ⋮ → Resources → `/local/nspanel-cards.js?v=0.19.0`, type
   **JavaScript module**

Home Assistant caches `/local/` hard. Bump the `?v=` when you update, or you will be looking at
the old file and wondering why nothing changed.

## Configuration

Every card has a **visual editor** — add one from the dashboard's card picker, or click the
pencil on an existing card, and you get HA's own controls: entity picker, icon picker,
switches, the lot. Every option in the tables below is in there.

The lists too: `presets`, `entities`, `buttons`, `switches` and `severity` are lists of
objects, and current Home Assistant draws those as a list with add, edit and delete and a
small form per item — an entity picker, a name, an icon. An older Home Assistant shows the
same field as a YAML box. Either way the editor never eats what you wrote by hand: it only
writes the fields it knows. (The probe card and the screensaver card have no editor.)

### Light

<table>
<tr>
<td valign="top">

```yaml
type: custom:nspanel-light-card
entity: light.dining_lights
title: Dining table
height: 260
presets:
  - name: Low
    brightness_pct: 15
  - name: Dinner
    brightness_pct: 45
    color_temp_kelvin: 2400
  - name: Full
    brightness_pct: 100
```

</td>
<td><img src="docs/images/light.png" alt="The card described on the left, at the top of a 480x480 panel, with a second preset-less light card below it" width="300"></td>
</tr>
</table>

That is the card at the top of the picture; below it is a second one with
`show_presets: false` and `height: 184`.

#### On/off lights

The same card also renders relay lights. It reads HA's `supported_color_modes`:
on/off lights show their state without percentages, a brightness drag or the default
brightness presets. Long-press opens a page with one big round on/off button. No extra YAML is needed.
Dimmable lights keep their controls when switched off, even if HA omits current brightness.
Missing, empty or unrecognized mode information falls back to on/off controls; an active
`color_mode: onoff` effect temporarily disables brightness and color adjustments.

Explicit presets stay visible but are disabled when they request unsupported capabilities;
they are never silently converted to a different action. Scenes remain available and
`brightness_pct: 0` still means off. Effect presets require the effect in HA's `effect_list`
and the effect capability. Unavailable entities disable all actions, including open-dialog
controls. The dialog follows external state and capability changes. Opening, dismissing or
cancelling a gesture sends no command.

<img src="docs/images/light-onoff.png" alt="An on/off light without a percentage or brightness presets" width="240">
<img src="docs/images/light-onoff-sheet.png" alt="The on/off control for a light without brightness: one big round amber power button labelled Turn off" width="240">

#### The card takes the light's colour

The fill is the bulb's own colour, not a fixed accent. The top card in the picture is a 2700K
warm white; the one below it is a colour lamp sitting on purple. Nothing to configure — Home
Assistant reports `rgb_color` for colour-temperature lights as well as colour ones, computed
from the kelvin, so a warm lamp tints the card warm on its own. A brightness-only or on/off
light reports no colour and keeps the amber default.

Bulb colours are not chosen to have text on them, though, and raw ones break the card at both
ends: a white or pale light washes the fill out until the label disappears into it, and a
saturated blue is so dark it vanishes against the card instead. So the colour is pulled into a
usable luminance band before it is used — scaled down when too bright, mixed toward white when
too dark. The hue survives, which is the part that matters: a blue lamp still reads blue.

Setting `accent` explicitly turns this off for that card — if you picked a colour, the card
does not argue — and `follow_color: false` turns it off while leaving the default amber.

| Option | Default | |
| --- | --- | --- |
| `follow_color` | `true` | use the bulb's colour for the fill, the level line and the sheet |

A preset takes any of `brightness_pct`, `color_temp_kelvin`, `rgb_color`, `effect`, or `scene`
(to fire a scene instead). `brightness_pct: 0` turns the light off.

### Cover

<table>
<tr>
<td valign="top">

```yaml
type: custom:nspanel-cover-card
entity: cover.blinds_living_room
title: Living room blinds
height: 260
presets:
  - name: Open
    position: 100
  - name: Privacy
    position: 35
  - name: Shut
    position: 0
```

</td>
<td><img src="docs/images/cover.png" alt="The card described on the left at 62% open, above a second cover card showing a closed blackout blind" width="300"></td>
</tr>
</table>

The fill descends from the top, the way a blind actually does: at 62% open it
covers the top 38% of the card.

Falls back to `open_cover` / `close_cover` when the entity doesn't advertise `SET_POSITION`.

### Climate

<table>
<tr>
<td valign="top">

```yaml
type: custom:nspanel-climate-card
entity: climate.living_room
title: Living room
height: 300
presets:
  - name: Eco
    temperature: 17
  - name: Day
    temperature: 20.5
  - name: Warm
    temperature: 22
```

</td>
<td><img src="docs/images/climate.png" alt="The climate card at a 21.5 degree target, reading Now 20.4 degrees and Heating, with Eco, Day and Warm presets" width="300"></td>
</tr>
</table>

The drag range is the thermostat's own `min_temp`/`max_temp` unless you narrow it with `min`
and `max` — worth doing, because 7–35 makes every drag a wild one. `step` defaults to `0.5`
here rather than the `5` the percentage cards use. The long-press sheet lists whichever
`hvac_modes` the entity advertises. A preset takes `temperature`, `hvac_mode`, `preset_mode`,
or any combination.

The strip under the card in that picture is a `nspanel-sensors-card`; the whole page is
in [the panel view example](#a-full-480480-panel-view) below.

### Media

<table>
<tr>
<td valign="top">

```yaml
type: custom:nspanel-media-card
entity: media_player.kitchen
title: Kitchen
height: 300
presets:
  - name: Radio 4
    source: BBC Radio 4
  - name: Jazz
    source: Jazz24
  - name: Quiet
    volume_pct: 15
```

</td>
<td><img src="docs/images/media.png" alt="A media card showing album art, a track title and artist, transport buttons and three favourite buttons, with the volume at 34 percent" width="300"></td>
</tr>
</table>

The card fill is **volume**, so the drag gesture that dims a light sets the volume here, and
the long-press sheet gives you an absolute slider with the same transport buttons. Tap is
play/pause and a long-press opens that sheet; `tap` and `long_press` change either one.

Presets on this card are **favourites**, not levels. Each takes a `source` (calls
`select_source`), a `media_content_id` with optional `media_content_type` (calls `play_media`),
a `volume_pct`, or a combination. There are none by default — the transport row is what most
panels want, and showing both rows needs about 300px.

Buttons grey themselves out when the player does not advertise the feature, and the whole card
degrades quietly: no `VOLUME_SET` and the fill still tracks your finger, it just does not send
anything.

Album art is the one thing in this bundle that decodes a bitmap. It is held to a fixed 76px
box, and the `src` is only assigned when the URL actually changes — reassigning the same `src`
makes the browser decode it again, and on a media card a render happens on every volume tick.
`show_art: false` drops it for the domain icon.

| Option | Default | |
| --- | --- | --- |
| `show_art` | `true` | album art, else the domain icon |
| `show_transport` | `true` | previous / play-pause / next |
| `tap` | `play_pause` | `play_pause`, `sheet` (full-screen control), `more_info` or `none` |
| `long_press` | `sheet` | takes the same four |
| `more_info` | `false` | the older spelling of `tap: more_info`; `tap` wins |
| `presets` | none | favourites: `source`, `media_content_id`, `volume_pct` |

`more_info` opens Home Assistant's dialog in a browser. The native app has no such dialog, so
there it opens the full-screen control.

### Buttons

<table>
<tr>
<td valign="top">

```yaml
type: custom:nspanel-button-card
height: 300
columns: 2
buttons:
  - entity: script.goodnight
    name: Goodnight
    icon: mdi:weather-night
    confirm: true
  - entity: script.good_morning
    name: Good morning
    icon: mdi:weather-sunset
  - entity: scene.movie
    name: Movie
    icon: mdi:sofa-outline
  - entity: script.leaving
    name: Leaving
    icon: mdi:lock
```

</td>
<td><img src="docs/images/scenes.png" alt="A four-button grid: Goodnight, Good morning, Movie and Leaving, with Leaving highlighted green because its script is running; below it a three-across row where the first button is icon-only and lit violet by a boolean" width="300"></td>
</tr>
</table>

For one button, skip the list:

```yaml
type: custom:nspanel-button-card
entity: script.goodnight
title: Goodnight
icon: mdi:weather-night
height: 144
```

`columns` puts 1, 2 or 3 across, never more than there are buttons: the buttons in a row
always share its full width, so two buttons under `columns: 3` are two half-width buttons — the
lower card in the picture is `columns: 3`, its first button icon-only and lit by a boolean. Six buttons is the cap; more than that on a 480px
panel is a list of things you cannot read, let alone hit.

**Every other card here reflects a state. These do not.** You press "Goodnight", the house
does fifteen things over the next minute, and the entity you pressed looks exactly as it did
before — so the card has to supply the acknowledgement itself. It does: the press scales the
button, a haptic fires, and the button holds an accent tick for `feedback_ms` (1.2s). A script
that reports `on` while it runs keeps the accent for as long as it is running, which is the
green button in the picture.

The other half of that problem is misfires. "Goodnight" at four in the afternoon is a
genuinely annoying thing to do to a household, and a wall panel is exactly what people brush
past. `confirm: true` makes a button ask for a second tap within three seconds, and say so
while it waits.

The service is worked out from the entity's domain — `script.turn_on`, `scene.turn_on`,
`automation.trigger`, `button.press`, `input_button.press`, `vacuum.start`, and
`homeassistant.toggle` for anything else, which covers lights, switches and input booleans.
Override it per button with `service:` and optional `data:`, with or without an entity:

```yaml
buttons:
  - name: Ping my phone
    service: notify.mobile_app_pixel
    data:
      message: The panel says hello
```

A long-press on a button opens more-info for its entity, which is where you go to find out why
the scene did not do what you expected.

| Option | Default | |
| --- | --- | --- |
| `buttons` | — | up to 6; `entity` alone is the one-button shorthand |
| `columns` | `2` | 1–3, capped at the number of buttons; a row is always shared by the buttons in it |
| `confirm` | `false` | ask for a second tap; also settable per button |
| `confirm_text` | `Tap again` | shown while it waits; the default follows the [language](#language) |
| `feedback_ms` | `1200` | how long the tick holds; `0` is no tick at all. Also settable per button, for a switch that answers with its own state |
| `haptics` | `true` | |
| `more_info` | `true` | long-press opens the dialog |

**Lit by something else, in its own colour, or icon only.** A button is lit while its own
entity is `on` - a running script, a switch, a boolean. `state_entity` lights it from another
entity instead: a scene button that glows while the `input_boolean` your automation sets is
on. `color` gives that button its own lit colour, and `show_name: false` drops the name so
the icon takes the room, on the card or per button:

```yaml
type: custom:nspanel-button-card
height: 144
columns: 3
show_name: false
buttons:
  - entity: script.movie_mode
    icon: mdi:movie-open
    state_entity: input_boolean.movie_mode
    color: '#a78bfa'
  - entity: script.normal
    icon: mdi:skip-backward
  - entity: scene.bright
    icon: mdi:white-balance-sunny
    show_name: true
    name: Bright
```

| Option | Default | |
| --- | --- | --- |
| `show_name` | `true` | `false` shows the icon only; also settable per button |

Per button: `entity`, `name`, `icon`, `service`, `data`, `confirm`, `confirm_text`,
`state_entity`, `color`, `show_name`.

### Swipe

```yaml
type: custom:nspanel-swipe-card
dots: true            # the page dots at the bottom; default true
start: 0              # the page to open on; default 0
card_spacing: 12      # px between pages; default 12
cards:
  - type: vertical-stack
    cards: [...]      # page 1
  - type: vertical-stack
    cards: [...]      # page 2
```

The panel's own pager: pages side by side, a finger moves between them, dots say where you
are. Each page is one card, usually a vertical-stack that adds up to the panel's height. It is
a native scroll-snap container, not a script - the cards release sideways drags to it and the
browser pans on the compositor, which is the smoothest thing this hardware does. The native app
reads the same card as its list of pages and honours `dots` and `start`.

If you already use [simple-swipe-card](https://github.com/nutteloost/simple-swipe-card),
nothing changes: the app treats any swipe card the same, and this card understands
`show_pagination: false` too. Switching is one word in the YAML.

| Option | Default | |
| --- | --- | --- |
| `cards` | — | the pages |
| `dots` | `true` | page dots; `show_pagination: false` means the same |
| `start` | `0` | first page shown |
| `card_spacing` | `12` | px between pages |

### Switches

<table>
<tr>
<td valign="top">

```yaml
type: custom:nspanel-switch-card
height: 300
columns: 2
switches:
  - entity: switch.garden_lights
    name: Garden
    icon: mdi:flower
  - entity: switch.fountain
    name: Fountain
  - entity: input_boolean.guest_mode
    name: Guest mode
    icon: mdi:account-group
  - entity: fan.bedroom
    name: Bedroom fan
```

</td>
<td><img src="docs/images/switches.png" alt="A four-tile switch grid: Garden and Guest mode lit amber and marked On, Fountain and Bedroom fan dim and marked Off; below it a three-across row with one tile greyed out as unavailable" width="300"></td>
</tr>
</table>

For one switch, skip the list: `entity: switch.garden_lights` with `title` and `icon`, as on
the button card.

The button card fires and forgets; this one reflects. Each tile is lit in the accent while its
entity is `on`, with the state written under the name, and a tap turns it the other way. The
tap is echoed at once: the tile shows the new state for `echo_ms` before Home Assistant
answers, so a slow round-trip never shows the old state under a finger. The card calls
`homeassistant.turn_on` or `turn_off` for what the tap wants rather than `toggle`, so two
quick taps cannot race each other into the wrong state.

It takes anything whose whole story is on or off: `switch`, `input_boolean`, `fan`,
`automation` (enabled or not), `humidifier`, `siren`, `remote`. Lights have their own card,
with a level. Icons are the entity's own, or per domain — a toggle for switches and booleans,
a fan, a robot — in the off variant while off. An entity that is missing or `unavailable` is
greyed out and says so. A long-press opens more-info.

| Option | Default | |
| --- | --- | --- |
| `switches` | — | up to 6; `entity` alone is the one-switch shorthand |
| `columns` | `2` | 1–3, capped at the number of switches; a row is always shared |
| `echo_ms` | `1500` | how long the tap's state outranks Home Assistant's |
| `show_name` | `true` | `false` hides the name; also settable per switch |
| `show_state` | `true` | `false` hides the On/Off line; with both off the tile is the icon alone, lit while on |
| `on_text` | `On` | the line under the name while on; the default follows the [language](#language) |
| `off_text` | `Off` | the line under the name while off; the default follows the [language](#language) |
| `haptics` | `true` | |
| `more_info` | `true` | long-press opens the dialog |

Per switch: `entity`, `detail_entity`, `name`, `icon`, `show_name`, `show_state`.
`detail_entity` optionally selects a different entity for long-press more-info;
it is also accepted beside `entity` in the single-switch shorthand. A short tap,
tile state and availability still use `entity`. Without a non-empty string target,
details use `entity` as before. `more_info: false` disables details for either target.
No entity relationship is inferred. The native app opens its matching detail sheet;
the browser opens Home Assistant more-info. Older bundles ignore this option.

```yaml
type: custom:nspanel-switch-card
switches:
  - entity: switch.extractor_power
    detail_entity: fan.extractor
    name: Extractor
    icon: mdi:fan
```

Run `python3 dev/check-switch-tests.py --browser /path/to/chromium` to verify
target routing, unchanged tap commands, fallback values, configuration updates
and editor support with fake HA.

### Camera

<table>
<tr>
<td valign="top">

```yaml
type: custom:nspanel-camera-card
entity: camera.doorbell
title: Front door
height: 300
interval: 1        # seconds between pictures; default 1
fit: cover         # fill the card and crop (default), or contain
show_name: true    # the name over the picture; default true
```

</td>
<td><img src="docs/images/camera.png" alt="A camera card showing a driveway with the name Front door over the picture, above a row of three icon-only switch tiles, two of them lit" width="300"></td>
</tr>
</table>

Not video, on purpose. The card asks Home Assistant's camera proxy for a still at the card's
own size and replaces it about once a second - and **only while the card is on screen**. Put it
on its own page of the swipe card and it costs nothing at all while another page is showing or
the screensaver is up; swipe to it, or let an automation turn the page, and the first picture
is there in a fraction of a second. That is what this hardware can afford: no decoder, no
stream held open, and Home Assistant scales the still, so a 4 MP doorbell sends about 150 kB a
picture rather than 1.5 MB. It works with every camera Home Assistant has, whatever it speaks
upstream. The next picture is requested when the last one has arrived, so a slow network slows
the pictures down instead of piling requests up. `interval: 0.5` is livelier; a camera that
only matters as a glance can take `5`.

The picture's address is the one Home Assistant gives the camera itself (its
`entity_picture`, the same one HA's picture cards use), relative to your Home Assistant. The
card never puts a URL with a token in it together, so there is nothing for it to send
anywhere else.

If the card stays on "No picture", ask Home Assistant for the still yourself: open
`http://<your-ha>:8123/api/camera_proxy/camera.doorbell` in a browser where you are logged in.
When Home Assistant cannot produce a still for a camera, the card cannot show one, and the
native app's log (`adb logcat -s flutter`) names the reason, for example `HTTP 500`.

In a browser a tap opens Home Assistant's own live view of the camera. In the native app the
card is the same still, lazily loaded the same way.

**A doorbell.** With the native app each panel is a device with a **Screensaver** switch and
a **Page** number, so the doorbell can wake the panel, turn to the camera page, ring, and go
back by itself (pages count from 0; here the camera is the third page):

```yaml
alias: Doorbell on the hallway panel
triggers:
  - trigger: state
    entity_id: binary_sensor.doorbell_button
    to: "on"
actions:
  - action: switch.turn_off            # wake it, backlight included
    target:
      entity_id: switch.nspanel_hallway_screensaver
  - action: number.set_value           # turn to the camera page
    target:
      entity_id: number.nspanel_hallway_page
    data:
      value: 2
  - action: notify.send_message        # and ring
    target:
      entity_id: notify.nspanel_hallway_announce
    data:
      message: '{"sound": "doorbell", "volume": 80}'
  - delay: "00:01:00"
  - action: number.set_value           # back to the first page
    target:
      entity_id: number.nspanel_hallway_page
    data:
      value: 0
mode: restart
```

| Option | Default | |
| --- | --- | --- |
| `interval` | `1` | seconds between pictures, 0.2 at the least |
| `fit` | `cover` | `contain` shows the whole picture with black around it |
| `show_name` | `true` | the name over the picture |
| `more_info` | `true` | tap opens Home Assistant's live view (browser only) |

### Alarm

<table>
<tr>
<td valign="top">

```yaml
type: custom:nspanel-alarm-card
entity: alarm_control_panel.home
title: Alarm
modes: [home, away, night]
height: 200
```

</td>
<td><img src="docs/images/alarm.png" alt="Two alarm cards: one disarmed with Home, Away and Night buttons in green; one armed away in red, changed by Menno, with a single Disarm button" width="300"></td>
</tr>
</table>

Disarmed, the card offers one button per mode. Armed, arming, pending or triggered, it offers
one thing: **Disarm**. The state line does the talking — green at rest, red when set, amber
while it is counting, and the whole card tints when it has gone off, once, without pulsing.
`changed_by` shows underneath when the alarm reports it.

When the alarm wants a code (`code_format` is set: always to disarm, and to arm unless
`code_arm_required` is false) the button opens a full-screen keypad: masked dots, 3×4 keys,
one confirm button named after the action. A refused code — Home Assistant rejects the
service call — says "Wrong code", clears, and leaves the keypad open. A text-format code
gets a text field instead.

A mode listed in `modes` that the alarm does not support (by `supported_features`) is
hidden rather than drawn dead.

**The code is the alarm's, not the card's.** Home Assistant checks it: a disarm with a wrong
or missing code is refused by HA itself, so nothing on the panel can get around it. What the
card does is ask when HA will want one. An alarm set up *without* a code disarms with one tap
here, exactly as it does in HA's own alarm panel card - give it a code.

**No alarm yet?** Home Assistant ships one, the manual alarm, in `configuration.yaml`:

```yaml
alarm_control_panel:
  - platform: manual
    name: Home
    code: "1234"
    code_arm_required: false   # arm with a tap, disarm with the code
    arming_time: 30            # seconds to leave
    delay_time: 20             # seconds to disarm after a trigger
    trigger_time: 300
    disarmed:
      trigger_time: 0
```

That gives you `alarm_control_panel.home`. Your door and motion sensors trigger it from an
automation that calls `alarm_control_panel.alarm_trigger` while it is armed, and a second
automation on `triggered` rings the panels (`sound:alarm`, see the app's README). The
[Alarmo](https://github.com/nielsfaber/alarmo) integration from HACS does all of that with
a UI - sensors per mode, a code per person, notifications - and shows up here the same way.

| Option | Default | |
| --- | --- | --- |
| `modes` | `[home, away]` | which arm buttons, in order: `home`, `away`, `night`, `vacation`, `custom_bypass` |
| `icon` | `mdi:shield-off-outline` | the icon while disarmed; the armed and alarm states keep their own |
| `sounds` | `true` | the native app rings its built-in armed / disarmed / alarm sounds on state changes; this bundle ignores it |
| `haptics` | `true` | native app only |
| `more_info` | `true` | a tap on the state opens the dialog |

### Sensor

<table>
<tr>
<td valign="top">

```yaml
type: custom:nspanel-sensor-card
entity: sensor.living_co2
title: Living room CO₂
height: 222
min: 400
max: 1600
severity:
  - above: 800
    color: '#f0a03c'
  - above: 1200
    color: '#f87171'
```

</td>
<td><img src="docs/images/info.png" alt="Two sensor cards: a CO2 reading of 968 ppm with an amber range bar, and a temperature of 20.4 degrees with a humidity line underneath" width="300"></td>
</tr>
</table>

`min` and `max` turn the card into a bar; without both, it is just the number. `severity`
recolours it — the last match wins, so the list reads the way you would say it. An entry takes
`above`, `below`, or both for a band.
`secondary` puts a second entity on the line underneath, which is the lower card in the
picture:

```yaml
type: custom:nspanel-sensor-card
entity: sensor.living_temp
title: Living room
secondary: sensor.living_hum
height: 222
```

| Option | Default | |
| --- | --- | --- |
| `min` / `max` | — | both needed for the bar |
| `bar` | on when `min` and `max` are set | `false` forces it off |
| `severity` | — | `[{above, below, color}]`, last match wins |
| `secondary` | — | an entity for the line underneath |
| `unit` | the entity's own | `''` to hide it |
| `decimals` | 1 below 100, 0 above | |
| `tap_action` | more-info | HA's own action; see [below](#a-tap-that-does-something-else) |

### Sensors

```yaml
type: custom:nspanel-sensors-card
title: Outside
height: 144
entities:
  - entity: sensor.outside_temp
    name: Outside
  - entity: sensor.outside_hum
    name: Humidity
  - entity: sensor.wind
    name: Wind
```

Two to four entities; a fifth is ignored rather than squeezed in. An entry is either a bare
`sensor.x` or a map taking `entity`, `name`, `icon`, `unit`, `decimals`, `tap_action`,
`state_entity` and `color`.
`show_icons: false` drops the icons and gives the numbers the room. A `tap_action` on the card
applies to every reading; one on an entry applies to that reading and wins over the card's.

#### A tap that does something else

A tap on a reading opens its more-info dialog. `tap_action` replaces that, in the same shape
HA's own cards and Mushroom take, so a config written for those moves across unchanged - here
the attic's temperature is also the button for its radiator:

```yaml
type: custom:nspanel-sensors-card
title: Attic
entities:
  - entity: sensor.attic_temperature
    name: Attic
    tap_action:
      action: perform-action
      perform_action: switch.toggle
      target:
        entity_id: switch.attic_radiator
  - sensor.attic_humidity
```

Inside Home Assistant the action is handed to HA itself, so everything it supports works:
`more-info`, `toggle` (the reading's own entity), `perform-action` (and the older
`call-service`), `navigate`, `url`, `assist`, `fire-dom-event`, `none`, and `confirmation`.
`more_info: false` only matters when there is no `tap_action`. On the
[kiosk page](#running-it-without-the-home-assistant-frontend) there is no frontend to hand it
to: `toggle`, `perform-action` and `url` run, the rest do nothing. The
[native app](#the-native-app) runs `toggle` and `perform-action`.

#### A reading that lights up

A reading shows a number, so it cannot show whether the switch behind its tap is on. Give it a
`state_entity` and it can: while that entity is `on`, the tile, icon and name take the colour,
and the number stays white. `color` is that colour, in hex; without it the card's `accent` is
used. The same two options the [button card](#buttons) has:

```yaml
type: custom:nspanel-sensors-card
title: Attic
entities:
  - entity: sensor.attic_temperature
    name: Attic
    state_entity: switch.attic_radiator
    color: '#ffa500'
    tap_action:
      action: perform-action
      perform_action: switch.toggle
      target:
        entity_id: switch.attic_radiator
```

It follows the switch, not the tap, so it is also right when an automation turned the radiator
on. `color` does nothing without a `state_entity`. The native app does the same from app 0.13.0.

### Status

<table>
<tr>
<td valign="top">

```yaml
type: custom:nspanel-status-card
title: House
height: 444
only_problems: false
entities:
  - binary_sensor.front_door
  - entity: binary_sensor.back_door
    name: Back door
  - binary_sensor.kitchen_window
  - entity: binary_sensor.leak_kitchen
    name: Kitchen leak
  - entity: lock.front_door
    name: Front lock
  - entity: cover.garage
    name: Garage
```

</td>
<td><img src="docs/images/status.png" alt="Six status tiles; the open back door is highlighted in amber while the closed doors, window, leak sensor, lock and garage stay grey" width="300"></td>
</tr>
</table>

What counts as a problem is the obvious thing per domain: a `binary_sensor` that is `on`, a
`lock` that is `unlocked`, a `cover` that is `open`, a `person` that is `not_home`. An entity
that is missing, `unavailable` or `unknown` counts too — a sensor that stopped reporting is
exactly the thing you want a wall panel to tell you about. Override it per entity with
`problem_when: [state, ...]`.

To tell a leak from a window left open, give an entity its own colours. `color` is its icon
and text and tints the tile, and `background` sets the tile outright. Both are hex, and both
only show while that entity is a problem, so a normal tile stays quiet:

```yaml
type: custom:nspanel-status-card
only_problems: true
entities:
  - entity: binary_sensor.leak_kitchen
    color: "#ff5252"
  - entity: binary_sensor.window_bedroom
    color: "#ffd166"
    background: "#3a3010"
```

A number can sit among them too. `decimals` rounds it and adds the entity's own unit (`unit`
sets another one, `''` hides it), and `severity` colours the tile by its value: the same list
as on the [sensor card](#sensor), with a `background` as well. This is grid power, green while
the house exports and red while it imports:

```yaml
type: custom:nspanel-status-card
height: 86
entities:
  - entity: sensor.grid_power
    name: Grid
    decimals: 2
    severity:
      - below: 0
        color: "#ffffff"
        background: "#2e7d32"
      - above: 0
        color: "#ffffff"
        background: "#c62828"
```

A `severity` colour is not a problem: it does not make a tile appear under `only_problems`.

With `only_problems: true` the card shows nothing but what is wrong, and an all-clear when
there is nothing — which makes it the fastest card on the panel to read. `columns` takes 1, 2
or 3 across, the same as the button card; `all_clear` sets the text (by default "All clear" in
the [language](#language)).

Each row of tiles is 62 px plus a 10 px gap, inside the card's padding, so a 240 px card holds
three rows: six entities at two across. Tiles that do not fit are cut off at the card's edge,
so give the card more `height`, a third column, or `only_problems: true` for a long list.

### Weather

<table>
<tr>
<td valign="top">

```yaml
type: custom:nspanel-weather-card
entity: weather.home
title: Amsterdam
height: 288
forecast_type: daily
forecast_count: 4
show_precipitation: true
```

</td>
<td><img src="docs/images/sky.png" alt="A weather card showing 14 degrees, partly cloudy, with a four-day forecast strip and the chance and amount of rain under each day, above a clock card reading 22:20" width="300"></td>
</tr>
</table>

Since Home Assistant 2024.4 a forecast is a websocket subscription rather than an attribute,
so the card subscribes itself and drops the subscription when it leaves the DOM. On a core old
enough not to have that command it falls back to the entity's `forecast` attribute. Set
`show_forecast: false` for current conditions only, or `show_current: false` for the forecast
alone: the title and the strip, for when a sensor of your own shows the temperature and the
provider's number would only argue with it. About `height: 160` is enough for that (180 with
`show_precipitation`); the native app draws it from app 0.12.1.

The strip starts at the hour (or day) you are in. An hour is dropped when the next one
begins and a day at midnight, also when Home Assistant has not sent a new forecast since -
most providers update once an hour at best.

`show_precipitation: true` puts the rain under each hour or day: the chance and the amount,
`80% · 1.2mm`, so a drizzle and a downpour look different. The amount is there for dry hours
too (`3% · 0mm`). It is blue when it is worth noticing - a chance of 30% or more, or any rain
at all - and grey when it is dry. Both come from the weather provider; most send them (Met.no,
the default, does, hourly and daily). A provider that sends only one shows that one, and one
that sends neither shows a dash. The line
needs about 20 px, so give the card a little more `height` than before.

| Option | Default | |
| --- | --- | --- |
| `show_current` | `true` | the current conditions; `false` for the forecast alone |
| `show_forecast` | `true` | the forecast strip |
| `forecast_type` | `daily` | or `hourly` |
| `forecast_count` | `4` | 1-5 entries |
| `show_precipitation` | `false` | chance and amount of rain under each entry |

**Home Assistant's own weather card works on the panel too.** The native app draws
`type: weather-forecast` as this card - `entity`, `name`, `show_current`, `show_forecast`,
`forecast_type` and `forecast_slots` carry over - so a dashboard that already has one needs no rewrite there,
and `show_precipitation: true` works on it as well.

`style: pro` on this card is a full-screen weather page, drawn by the native app only. A
browser ignores the key and shows the normal card, so one dashboard works in both.

### Clock

<table>
<tr>
<td valign="top">

```yaml
type: custom:nspanel-clock-card
height: 220
hour_24: true
show_date: true
entity: calendar.family
weather_entity: weather.myhome
```

</td>
<td><img src="docs/images/clock.png" alt="A clock card with the date and the next waste collection under the time, and the current weather beside it" width="300"></td>
</tr>
</table>

No entity required. If you give it one, its state — or its `message` attribute, which is what
a calendar puts the event title in — becomes the line under the date. That is the lower card
in the weather picture above. `show_seconds: true` re-arms the timer every second instead of
every minute; the panel can take it, but it is one more thing running.

`weather_entity` puts the weather now beside the time: icon, temperature, condition and wind.
The native app draws it from app 0.14.0.

### Calendar

<table>
<tr>
<td valign="top">

```yaml
type: custom:nspanel-calendar-card
height: 456
days: 14
max_events: 7
entities:
  - calendar.waste
  - entity: calendar.family
    color: '#60a5fa'
colors:
  - match: bio
    color: '#4ade80'
    background: '#12301c'
  - match: wertstoff
    color: '#facc15'
    background: '#332b0a'
  - match: birthday
    color: '#f472b6'
```

</td>
<td><img src="docs/images/calendar.png" alt="A calendar card listing the coming days: Bioabfall tomorrow in green on a dark green row, a dentist appointment at 15:30 and swimming at 18:00 with a blue stripe, Wertstoff in yellow, a birthday in pink, then Restmüll and Papier" width="300"></td>
</tr>
</table>

The events of every calendar in `entities`, merged and in order, from today for `days` days.
The date is written once per day — *Today*, *Tomorrow*, then the weekday and date — and an
event that has started says when it ends. A finished event drops off on its own, and the
list moves on at midnight; nothing is polled for that.

`colors` is how a bin calendar becomes readable from across the room: the first rule whose
`match` is found in an event's title paints it — `color` the title and the stripe beside it,
`background` the row. Case is ignored and `match` may be a regex (`papier|karton`); one that
is not valid regex is matched as plain text. A calendar's own `color` only paints the stripe,
so you can still tell whose appointment it is. Tapping an event opens its calendar's more-info
dialog.

The events come from Home Assistant's calendar subscription, which pushes changes as they
happen (Home Assistant 2026.5 and later). On an older Home Assistant the card asks the REST
API every 15 minutes instead, and where it can do neither — the
[kiosk page](#running-it-without-the-home-assistant-frontend) or the
[native app](#the-native-app) against an old Home Assistant — each calendar shows the one next
event its state carries. The native app draws the same card from app 0.12.0, without the tap. Rows that do not fit the card's
`height` are left out rather than cut in half.

| Option | Default | |
| --- | --- | --- |
| `entities` | — | required; `calendar.x`, or `{entity, name, color}` — `name` is shown after the time |
| `days` | `7` | how far ahead, from the start of today; 1–62 |
| `max_events` | `5` | at most this many rows; fewer when the card is too short for them |
| `hour_24` | `true` | `false` for 3:30pm |
| `colors` | — | `[{match, color, background}]`, first match wins |
| `height` | `260` | |

### Markdown

```yaml
type: custom:nspanel-markdown-card
height: 300
align: center
transparent: true
content: |
  # Je vertrekt over {{ ((as_datetime(state_attr('timer.vertrektimer', 'finishes_at'))
     - now()).total_seconds() / 60) | round(0, 'ceil') | int }} min
  Alles uit, alarm aan, poort op slot
```

`content` is Markdown and may contain Jinja. Home Assistant renders the template
(`render_template` over the websocket) and sends it again whenever an entity it reads
changes, and once a minute when it reads `now()`; the card never evaluates a template itself.
The Markdown is the part a panel tile can hold: `#`, `##`, `###` headings, `-`/`*` and `1.`
lists, `---` rules, paragraphs (a single newline is a line break, as in HA's own markdown
card), and `**bold**`, `*italic*`, `~~strike~~`, `` `code` ``. No tables, images, links or
HTML. Text that does not fit the height is cut at the bottom.

| Option | Default | |
| --- | --- | --- |
| `content` | `''` | Markdown, templates allowed |
| `title`, `icon` | none | an optional header row |
| `align` | `start` | `center` centres every block, across and down |
| `transparent` | `false` | no card surface, for text straight on the page |
| `accent` | text colour | heading and list-marker colour |

The native app draws the same card from the same config, and draws Home Assistant's own
`type: markdown` card as this one too (`text_only: true` there is `transparent: true` here).

### Shared options

| Option | Default | |
| --- | --- | --- |
| `entity` | — | required |
| `title` | the entity's friendly name | what the card calls it |
| `name` | — | the older spelling of `title`; still works |
| `icon` | domain default | |
| `height` | `200` | card height in px; the editor's spinner stops at 900, YAML does not |
| `accent` | amber / sky | any hex |
| `presets` | 3 sensible ones | max 4 shown on the card |
| `show_presets` | `true` | |
| `live` | `false` | send updates mid-drag, throttled to 400 ms |
| `echo_ms` | `1500` | ignore incoming state for this long after a change |
| `drag_travel` | card height | px of travel for the full range |
| `swipe_safe` | `true` | give horizontal drags back to the page |
| `long_press` | `sheet` | or `none` |
| `long_press_ms` | `500` | |
| `step` | `5` | the ± buttons in the full-screen control |
| `haptics` | `true` | fires HA's `haptic` event |
| `more_info` | `true` | open HA's more-info dialog: on tap for the information and climate cards, on long-press for buttons; the media card defaults it to `false` because its tap is play/pause |

The drag, preset and long-press options apply to the control cards. The information cards take
`entity`/`entities`, `title`, `icon`, `height`, `accent` and `more_info`, plus whatever is
listed in their own section above (the sensor and sensors cards' `tap_action`, for one).

### A full 480×480 panel view

```yaml
kiosk_mode:
  hide_header: true
views:
  - type: panel
    cards:
      - type: custom:nspanel-swipe-card
        card_spacing: 12
        cards:
          - type: vertical-stack
            cards:
              - type: custom:nspanel-light-card
                entity: light.dining_lights
                title: Dining table
                height: 260
              - type: custom:nspanel-light-card
                entity: light.lounge_lamp
                title: Lounge lamp
                height: 184
                show_presets: false
          - type: vertical-stack
            cards:
              - type: custom:nspanel-cover-card
                entity: cover.blinds_living_room
                title: Living room blinds
                height: 260
              - type: custom:nspanel-cover-card
                entity: cover.bedroom_blackout
                title: Bedroom blackout
                height: 184
                show_presets: false
              # not a card: the native app's screensaver, kept with the rest
              - type: custom:nspanel-screensaver
                after: 300
                image_url: https://example.com/random-photo
```

`kiosk_mode` needs the [kiosk-mode](https://github.com/NemesisRE/kiosk-mode) HACS plugin and
only matters in a browser; the app has no header to hide.

An information page for the same panel:

```yaml
- type: vertical-stack
  cards:
    - type: custom:nspanel-climate-card
      entity: climate.living_room
      title: Living room
      height: 300
    - type: custom:nspanel-sensors-card
      title: Outside
      height: 144
      entities:
        - entity: sensor.outside_temp
          name: Outside
        - entity: sensor.outside_hum
          name: Humidity
        - entity: sensor.wind
          name: Wind
```

300 + 144 + the 12px gap fills a 480px panel exactly, the same way 260 + 184 does.

## `custom:nspanel-screensaver`

Not a card: a place in the dashboard to configure the
[native app](https://github.com/mennovanhout/nspanelpro-flutter)'s screensaver - the photo,
the clock, the weather, the backlight going off, the proximity wake. In a browser it renders
nothing at all; it is in this bundle so Lovelace does not show "custom element doesn't exist"
where it sits. Put it at the end of a vertical-stack rather than as its own page of a swipe
card, or the browser gets a blank page.

```yaml
- type: custom:nspanel-screensaver
  after: 300
  image_url: https://fastly.picsum.photos/id/650/440/440.jpg
  image_fit: cover
  clock_position: bottom-left
  clock_size: 80
  weather: weather.forecast_home
  sleep: true
  sleep_after: 1800        # half an hour of picture, then dark
```

| Option | Default | |
| --- | --- | --- |
| **When** | | |
| `after` | `300` | seconds without a touch before it starts; 10 at the least |
| **The picture** | | |
| `image_url` | none (black) | any URL that returns an image; one that returns a random image each time is ideal |
| `image_refresh` | `600` | seconds between new pictures while it runs; 30 at the least |
| `image_fit` | `contain` | `contain` shows the whole picture with black around it; `cover` fills the screen and crops |
| **The clock** | | |
| `clock` | `true` | `false` hides the time and the date |
| `clock_position` | `wander` | `wander` moves it every `move_every` seconds; or a fixed spot: `center`, `top-left`, `top`, `top-right`, `left`, `right`, `bottom-left`, `bottom`, `bottom-right` |
| `move_every` | `60` | seconds between spots while it wanders; 10 at the least |
| `clock_size` | `64` | height of the digits in px, 24-160; the date, the weather and the panel scale with it |
| `clock_date` | `true` | the day and date under the time |
| `hour_24` | `true` | `false` for a 12-hour clock, 3:05 with a small am/pm, as on the clock card (app 0.12.0) |
| `frost` | `true` | the frosted panel behind the clock; `false` for the text alone |
| **Weather** | | |
| `weather` | none | a `weather.*` entity: the condition and the temperature now, under the date |
| `weather_forecast` | `true` | with `weather`: today's high and low, and the chance and amount of rain when there is any |
| **Sleep** | | |
| `sleep` | `false` | turn the backlight fully off while it runs; walking up or Home Assistant turns it back on |
| `sleep_after` | `0` | seconds of picture before the backlight goes off; `0` is at once |
| **Waking up** | | |
| `wake_on_proximity` | `true` | someone walking up wakes it; touch always does |
| `keep_awake_on_proximity` | `false` | also hold the screensaver off while someone is near; off, walking past changes nothing |
| `proximity_delta` | `12` | how far the sensor must move from its resting level; 15% of that level is the floor, so a panel that rests at 400 needs 60 |
| `proximity_below` | none | wake when the reading drops below this, instead of the learned level |
| `proximity_above` | none | wake when the reading rises above this, instead of the learned level |

`after`, `sleep`, `sleep_after` and `proximity_delta` can also be set per panel from its device
page in Home Assistant (**Idle timeout**, **Sleep**, **Sleep after**, **Wake sensitivity**);
what is set there wins over this card for that one panel.

How the proximity wake learns its resting level, and why sleep is a real backlight-off rather
than brightness 0, is in the
[app's README](https://github.com/mennovanhout/nspanelpro-flutter#screensaver).

The native-only option `keep_awake_on_proximity: true` inhibits automatic sleep
while proximity is detected (default false). It has no web behavior and no web
editor control. Native `after`, `sleep`, and `sleep_after` retain their existing
meaning: for example, 15, true, and 0 switch the backlight off after 15 idle seconds;
MQTT can later change `sleep_after` to show the screensaver first. See the native
app README for display ownership, sensor thresholds and the 500 ms wake touch guard.

## The native app

On the panel itself, run these cards in
[nspanelpro-flutter](https://github.com/mennovanhout/nspanelpro-flutter) rather than in a
browser. It is a Flutter app that renders the same cards natively - it reads your Lovelace
dashboard over the websocket, so the YAML in this README is the one config for both - and it
makes the panel a Home Assistant device: proximity, illuminance, a screensaver, a speaker for
announcements and built-in sounds, and an update entity through which the panel installs new
releases itself. It starts on boot, and it clicks when touched. The reason it exists is the
panel's WebView: the frontend running inside it is most of the lag, and measured on the panel
the app is not close. The app also draws HA's own
`type: markdown` card natively, as its `custom:nspanel-markdown-card` (see Markdown above). The
[tutorial](https://github.com/mennovanhout/nspanelpro-flutter/blob/main/TUTORIAL.md) goes
from these cards to a working panel.

## Running it without the Home Assistant frontend

These cards are careful with the panel's frame budget, but they are passengers. Open a
dashboard in the companion app and the WebView is also running the whole HA frontend: Lit, the
entity registry, the view tree, the theme system. On a PX30 that is most of the cost, and no
amount of card tuning touches it.

`kiosk/` is the experiment that isolates it — the same cards, a websocket to Home Assistant,
and nothing else:

```
kiosk/index.html   the page
kiosk/app.js       websocket, pager, setup screen
kiosk/config.js    your pages and cards - yours to edit, never overwritten
kiosk/icons.js     <ha-icon> for pages that are not HA
```

It works because the cards' entire dependency on Home Assistant is `hass.states` and
`hass.callService` (plus `hass.connection.subscribeMessage`, for the weather forecast). That is
a small enough surface to reimplement in a few hundred lines.

**Install it:** copy `dist/` and `kiosk/` into `/config/www/nspanel/`, then open
`http://<your-ha>:8123/local/nspanel/kiosk/index.html` **on the panel** — the whole point is to
measure that WebView on that GPU, so a desktop browser will tell you nothing.

First run asks for your Home Assistant URL and a long-lived access token (profile → Security
→ bottom of the page). The token is kept in that panel's `localStorage`. **Do not put it in
`config.js`**: `/local/` is served without authentication, so a token in a file there is
readable by anything on your network. To get the setup screen back, hold two fingers still on
the page for a second - a gesture no card uses.

### Pages

`config.js` is a list of pages; each page is a vertical stack of cards, using the same configs
as the rest of this README (the `custom:` prefix is optional, so Lovelace card YAML converts
straight across). Swipe sideways to change page.

The pager is a native scroll-snap container, not a gesture handler. It does not have to be:
the cards already declare `touch-action: pan-x` and hand any horizontal-first drag straight
back — the same cooperation that makes them work inside a swipe card — so the browser pans on
the compositor and no script runs during a swipe at all.

### Two query flags

- `?stats=1` puts a frame counter in the corner. This page exists to answer "is it smooth", so
  measure rather than squint.
- `?mock=1` swaps in a fake Home Assistant (`dev/kiosk-mock.js`) that speaks the same websocket
  protocol, so you can try the page, and develop against it, without a real instance. Service
  calls mutate the fake house and echo back, so the round trip is real.

This is **experimental**, and deliberately not what HACS installs. It renders only these cards,
has no more-info dialog, and knows nothing about the rest of Home Assistant.

## Sizing for your panel

**Measure first.** A panel's physical resolution is not the number your cards are laid out in.
Android density decides how many **CSS** pixels the page gets, neither panel ships at 160 dpi,
and density is the single biggest variable here — bigger than which panel you own. Drop
`custom:nspanel-probe-card` on a dashboard once, read `viewport` and `panel` straight off the
glass, then set `height` to suit. Delete it afterwards; it is a tool, not furniture.

On the **Pro 86**, stock density is commonly changed with `adb shell wm density 148` (with
kiosk-mode) or `133` (without) — which hands the page ~519 or ~577 CSS px instead of 480.

The **Pro 120** ships at density 240, i.e. `devicePixelRatio` 1.5, so its 750×1334 screen
becomes roughly a **500×889** page in portrait and **889×500** in landscape. Measured on a unit
running an override of 280 (dpr 1.75), `screen` reported **763×429** in landscape. Both are a
long way from the 86.

The consequence is the opposite of what the spec sheet suggests. The 120 is not just taller —
**it is much wider in CSS pixels than the 86**, 500 or more against 480, and getting on for
900 across in landscape. Cards have more room in both directions, so raise `height` rather
than leaving Pro 86 values in place and wondering why the page looks empty. The editor's
spinner now goes to 900; YAML has never been capped at all.

The three-across grids on the button, switch and status cards stay capped at three even though
the width is there. That ceiling is about hitboxes and legibility at arm's length, not pixels.

The Pro 120 also rotates, which the 86 does not. Nothing in the cards is orientation-aware and
nothing needs to be — but a page laid out for 500×889 overflows at 889×500, so pick an
orientation and lay out for it, or keep a view per orientation.

`dev/bench.html` renders the rack at any of the three geometries — there are panel buttons at
the top of the page, or `?panel=120` / `?panel=120l` straight in the URL.

### A note on the browser baseline

The cards target Chromium 108, which is the floor: the minimum the HA Companion app needs on
Android 8.1. It is not what every panel runs. A Pro 120 measured for this repo reported
**WebView 138**, with `color-mix()` and `dvh` both supported. The floor stays where it is,
because Android System WebView updates through the Play Store and a panel that has never had
one is still a panel this has to work on — but if your own probe reports a recent WebView, the
card is not what is holding your dashboard back.

### Swap tap and hold actions

Light cards and switch cards support `swap_press_actions: true` (default
`false`). Tap opens details; hold performs the usual power action exactly once.
For a switch list, each entry may override the card setting with a boolean.
`detail_entity` still selects only the detail target; power uses the original
entity. Light `long_press: none` and switch `more_info: false` still disable
only the detail action, including when it moves to tap. Dragging and presets
keep their existing actions. Unavailable devices cannot send power commands.

```yaml
type: custom:nspanel-light-card
entity: light.example
swap_press_actions: true
long_press: sheet
show_presets: false
```

## Licence

MIT, Copyright (c) 2026 Menno van Hout. You can use, change and share this freely, including
commercially, as long as the copyright notice and the [LICENSE](LICENSE) stay with every copy.

### Light regression tests

Run `python3 dev/check-light-tests.py` with Chromium or Google Chrome installed (or pass
`--browser /path/to/chromium`). The dependency-free bench uses fake HA states and records
service calls without contacting a house. It covers capabilities, gestures, live dialogs,
presets and the shared slider defaults; CI runs it alongside the syntax check.
`dev/light-capabilities.json` mirrors the native app's capability fixtures. For visual
inspection, run `python3 dev/serve.py` and open `/dev/light-tests.html?preview=sheet`
(or `preview=onoff` / `preview=dimmer`).
