# CrowdHawk

[Website](https://chetan864.github.io/crowdhawk/) · [Runbooks](https://chetan864.github.io/crowdhawk/runbooks.html) · [API](https://chetan864.github.io/crowdhawk/api.html)

[Watch: anyone can report a blocked exit](https://youtu.be/3SlwkLfvZjI)

**When an exit is blocked, show everyone another way out.** Visitors scan a QR code and see the way out from where they stand. Staff close an exit or a staircase with one tap, and it changes for everyone.

For malls, hospitals, hotels, event venues and any other building where people may not know the way.

CrowdHawk helps people find an open way out. It doesn't replace fire alarms, exit signs, trained staff or the evacuation plan your law asks for. A fire safety officer must check each map before it's published.

## How to use it

1. Open the [staff page](https://chetan864.github.io/crowdhawk/staff.html), sign in with Google and add a picture of each floor plan.
2. Tap the exits, stairs, corridors and safe waiting places on it.
3. Fix what the check finds, have your fire safety officer walk the ways out, and publish.
4. Print the QR codes and stick them at the spots they name.
5. When someone reports a blocked way, check it and tap Close it. Nothing changes for visitors before that.

## Offices, campuses and research institutes

- **Private maps:** only the people who work there can open the map, with their work Google account. During Leave now it opens for everyone who scans.
- **IMDF import:** bring in floors, stairs and emergency exits from Apple's indoor map format. Room names stay out.
- **Directions:** visitors get to the right door with Google Maps or Apple Maps. No map data is copied from either.

Not for military or security sites, or any building without its owner's permission.

## Prices

| | Free | Pro |
|---|---|---|
| Price | 0 | $9.99 a month or $99 a year (₹928 or ₹9,194 in India), plus tax |
| Floors | 2 | 12 |
| QR code spots | 10 | 300 |
| People, with you | 2 | 25 |
| API | No | Yes |
| Private maps | No | Yes |

These prices are for the basic version. It can be customised to work with any database or system you use, priced separately. Support for very large sites and crowds can be added on request.

## What's in this repository

| Part | What it is |
|---|---|
| The files here, `icons/`, `media/` and `vendor/` | The website and the app's pages |
| `route.js` | Finds the way out. Used by the pages and the server |
| `imdf.js` | Reads a floor plan in Apple's indoor map format, on the owner's device |
| [`server/`](server) | The server: a Cloudflare Worker with a D1 database, and its tests |
| [`python/`](python) | `pip install crowdhawk`: the free Python package for the API (MIT) |
| [`tools/`](tools) | Writes the web pages and the sample mall |

No passwords or keys are kept here. All rights reserved, except the Python package, which is MIT.

Suggestions are welcome in [issues](https://github.com/chetan864/crowdhawk/issues). The whole CrowdHawk app is for sale; contact details are on the [website](https://chetan864.github.io/crowdhawk/).
