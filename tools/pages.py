# Writes CrowdHawk's web pages. Run: python3 tools/pages.py
import html, json, os
D = os.path.dirname(os.path.dirname(os.path.abspath(__file__))) + "/"
API = "https://crowdhawk-api.chetan-vs9202.workers.dev"; SITE = "https://chetan864.github.io/crowdhawk/"; MAIL = "chetan.vs9202@gmail.com"; V = "110"
BASE = "base-uri 'none'; form-action 'self'; object-src 'none'"; pad = "https://*.paddle.com"
simple = f"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self' {API}; {BASE}"
go = f"default-src 'self'; script-src 'self' https://accounts.google.com/gsi/client; style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style; img-src 'self' data: {API} https://*.googleusercontent.com; connect-src 'self' {API} https://accounts.google.com/gsi/; frame-src https://accounts.google.com/gsi/; {BASE}"
home = f"default-src 'self'; script-src 'self' https://cdn.paddle.com; style-src 'self' 'unsafe-inline' https://cdn.paddle.com; img-src 'self' data: {pad}; connect-src 'self' {API} {pad}; frame-src {pad}; {BASE}"
staff = f"default-src 'self'; script-src 'self' https://accounts.google.com/gsi/client https://cdn.paddle.com; style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style https://cdn.paddle.com; img-src 'self' data: blob: {API} {pad} https://*.googleusercontent.com; connect-src 'self' {API} https://accounts.google.com/gsi/ {pad}; frame-src https://accounts.google.com/gsi/ {pad}; {BASE}"
def head(title, desc, csp, extra="", idx=True):
    return f'''<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta http-equiv="Content-Security-Policy" content="{csp}">
<meta name="referrer" content="no-referrer">
<meta name="theme-color" content="#0a7040">
<meta name="description" content="{desc}">
{'' if idx else '<meta name="robots" content="noindex">' + chr(10)}<link rel="icon" href="icons/icon-192.png">
<link rel="apple-touch-icon" href="icons/icon-192.png">
<link rel="manifest" href="manifest.webmanifest">
<link rel="stylesheet" href="app.css?b={V}">
{extra}<title>{title}</title>
</head>
'''
top = lambda right="": f'<header class="top"><a class="brand" href="./"><img src="icons/icon-192.png" alt="" width="34" height="34">CrowdHawk</a>{right}</header>\n'
foot = '<footer class="foot"><a href="runbooks.html">Runbooks</a> · <a href="api.html">API</a> · <a href="privacy.html">Privacy</a> · <a href="terms.html">Terms and refunds</a> · <a href="https://chetan864.github.io/">Hawk family</a></footer>\n'
note = '<p id="installNote" class="card small" hidden><b>iPhone or iPad:</b> open this page in Safari, tap Share, then Add to Home Screen.<br><b>Android or a computer:</b> in Chrome or Edge, open the ⋮ menu and choose Install or Add to Home screen.</p>'
key = '<ul class="key"><li><i class="k-exit"></i>Exit and way out</li><li><i class="k-stairs"></i>Stairs</li><li><i class="k-safe"></i>Safe waiting place</li><li><i class="k-spot"></i>QR code spot</li><li><i class="k-shut"></i>Closed</li></ul>'
peel = '<link rel="stylesheet" href="peel.css">\n'
W = lambda f, s: open(D + f, "w", encoding="utf8").write(s)
LIMITS = "CrowdHawk helps people find an open way out. It doesn't replace fire alarms, exit signs, trained staff or the evacuation plan your law asks for. A fire safety officer must check your map before you publish it."

W("go.html", head("Way out · CrowdHawk", "The way out from where you are.", go, idx=False) + f'''<body class="go">
{top()}<main>
<div id="leave" class="leave" role="alert" hidden><b>Leave the building now</b>Walk, don't run. Follow staff.</div>
<div id="off" class="card" hidden><h1>Way out</h1><p id="offText">Loading the map. If you need to leave now, follow the green exit signs.</p></div>
<div id="join" class="card" hidden><h1>This map is private</h1><p id="joinText" role="status"></p><div id="google"></div><p class="small muted">In an emergency, don't stop to sign in. Follow the green exit signs and staff. CrowdHawk keeps your email address to know you may open this map. <a href="privacy.html">Privacy</a></p></div>
<div id="page" hidden>
<p id="net" class="warnbox" role="status" hidden></p>
<p class="muted" id="place"></p>
<div aria-live="polite"><h1 id="title"></h1>
<div id="none" class="leave" hidden><b>No open way out from here</b>Stay with staff and do what they say. If you're alone, call the emergency number and say where you are.</div>
<ol class="steps" id="steps"></ol></div>
<div id="avoid" class="warnbox" hidden><p id="avoidText"></p><button id="clearAvoid" class="mini" type="button">It's open after all</button></div>
<p class="rule"><b>Don't use the lifts.</b>If staff or a green exit sign tell you something different, follow them.</p>
<label class="check"><input type="checkbox" id="noStairs">I can't use stairs</label>
<div id="maps"></div>
<details class="card" id="whereBox"><summary>I'm somewhere else</summary><label for="where">Where are you?</label><select id="where"></select></details>
<details class="card" id="reportBox"><summary>Something is blocked or wrong</summary><p class="small muted gap">In a fire, get out first and tell staff. Don't stop to fill this in.</p><label for="what">Where?</label><select id="what"></select><p class="gap"><b>What's wrong?</b></p><div class="row" id="kinds"><button type="button" class="mini" data-kind="blocked">It's blocked</button><button type="button" class="mini" data-kind="locked">It's locked</button><button type="button" class="mini" data-kind="wrong">The map is wrong here</button></div><p id="sent" class="gap" role="status"></p></details>
<details class="card" id="getThere" hidden><summary>Not here yet? Directions to a door</summary><ul class="list" id="doors"></ul></details>
<p class="small muted"><span id="by"></span> <span id="anon">CrowdHawk doesn't know who you are.</span><span id="signed" hidden>You're signed in. <button id="signOut" class="text" type="button">Sign out</button></span> <a href="privacy.html">Privacy</a></p>
</div>
<noscript><div class="card">This page needs JavaScript. Follow the green exit signs and staff. Don't use the lifts.</div></noscript>
</main>
<script type="module" src="go.js?b={V}"></script>
</body>
</html>
''')

W("staff.html", head("Staff · CrowdHawk", "Close an exit, change the map, print the QR codes.", staff, idx=False) + f'''<body>
{top('<div class="row"><button id="installBtn" class="mini" hidden>Install</button><button id="signOut" class="mini" hidden>Sign out</button></div>')}<main class="wide xl">
{note}
<p id="status" class="err" role="status"></p>
<section id="signin" class="card" hidden><h1>Look after your exits</h1><p class="proNote card small" hidden><b>To get Pro:</b> sign in and name your place. Then choose monthly or yearly.</p><p>Sign in to set up your place, or to close an exit at a place you were added to.</p><div id="google"></div><p class="small muted">CrowdHawk keeps your email address, so owners can add staff by email. <a href="privacy.html">Privacy</a> · <a href="terms.html">Terms</a></p></section>
<form id="setup" class="card" hidden novalidate><h1>Set up your place</h1>
<label for="placeName">Name of your place</label><input id="placeName" type="text" maxlength="60" placeholder="City Mall" aria-describedby="setupErr">
<p id="setupErr" class="err" aria-live="polite"></p><button class="main big full">Start my map</button>
<p class="small muted">{LIMITS} By going on, you accept the <a href="terms.html">terms</a>.</p></form>
<section id="work" hidden>
<h1 id="placeTitle"></h1><div id="alerts"></div><div id="places" class="chips"></div>
<nav class="chips" id="tabs" aria-label="Parts of this page"><button type="button" data-tab="exits">Exits</button><button type="button" data-tab="map">Map</button><button type="button" data-tab="codes">QR codes</button><button type="button" data-tab="more">People and settings</button></nav>
<div data-pane="exits"><p id="notLive" class="card" hidden></p><div id="liveBox"><p id="stuck" class="leave" role="alert" hidden></p><div id="reports" class="warnbox" role="status" hidden><h2>People reported a problem</h2><p class="small">Nothing has changed for visitors yet. Send someone to look, then close it or say it's clear.</p><ul class="list" id="reportList"></ul></div><div class="wide2"><div>
<div class="view"><canvas id="view" role="img" aria-label="The building in 3D. The list has every exit and stairs."></canvas><div class="zoom"><button id="zout" aria-label="Smaller">−</button><button id="zin" aria-label="Bigger">+</button></div><p class="hint">Drag to turn it. Tap a QR spot to see its way out.</p></div>
{key}<label class="check"><input type="checkbox" id="noStairs">Show ways out without stairs</label><p id="picked" aria-live="polite"></p>
<details class="card"><summary>What changed, and who did it</summary><ul class="list" id="log"></ul></details></div><div>
<div class="card"><h2>Exits, stairs and corridors</h2><p class="muted small">Close one, and every visitor's way out changes.</p><ul class="list" id="points"></ul></div>
<div id="alarmBox" class="card"></div></div></div></div></div>
<div data-pane="map" hidden><input type="file" id="floorFile" accept="image/png,image/jpeg,image/webp" hidden>
<input type="file" id="imdfFile" accept=".zip,.imdf,application/zip" hidden><div id="floors" class="chips"></div><div id="imdfBox" class="card" role="status" hidden></div><div id="noFloor" class="card"><h2>Add your ground floor</h2><p>Use a picture of the floor plan: a scan, a screenshot of a PDF, or a clear photo of the evacuation plan on the wall. Start with the lowest floor.</p><p class="muted small">Big building with its own digital maps? If your maps team can export an IMDF file (Apple's indoor map format), tap Import IMDF.</p></div>
<div id="editBox"><div class="tools" id="tools"></div><p id="help" class="muted"></p><div class="wide2"><div><div class="edit" id="edit"></div><div class="row gap"><label class="check"><input type="checkbox" id="chain" checked>Join each new point to the last one</label><button id="eout" class="mini" type="button" aria-label="Zoom out">−</button><button id="ein" class="mini" type="button" aria-label="Zoom in">+</button></div></div><div class="card" id="point"></div></div></div>
<p id="saved" class="muted" role="status"></p>
<div class="card" id="probBox"><h2>Check before you publish</h2><ul class="probs" id="probs"></ul>
<form id="pubForm" novalidate><label for="approver">Who checked this map? <span>Your fire safety officer, or the person responsible by law</span></label><input id="approver" maxlength="80" autocomplete="off" aria-describedby="pubErr">
<label class="check"><input type="checkbox" id="okd">They walked these ways out and say they're right</label><p id="pubNote" class="muted small"></p><p id="pubErr" class="err" aria-live="polite"></p><button id="pubBtn" class="main">Publish to visitors</button></form></div></div>
<div data-pane="codes" hidden><div class="card"><div class="between"><h2>QR codes to stick on the wall</h2><button id="printAll" class="main mini" type="button">Print all</button></div><p class="muted">Each code opens the way out from that spot. Stick it only at the spot it names, next to the fire notice.</p><ul class="list" id="codes"></ul></div><div class="card" id="visitLink"><h2>A link to send before a visit</h2><p id="visitText" class="muted"></p><button id="copyVisit" class="mini" type="button">Copy the link</button></div></div>
<div data-pane="more" hidden><div class="card" id="pro"></div><div class="card" id="people"></div><div class="card" id="access"></div><div class="card" id="api"></div><div class="card" id="set"></div></div>
</section>
</main>
{foot}<div id="toast" role="status" aria-live="polite"></div>
<div id="poster" aria-hidden="true"></div>
<script src="vendor/qrcode.js"></script>
<script type="module" src="staff.js?b={V}"></script>
</body>
</html>
''')

steps = [("Vikram adds the floor plans", 'He opens the <a href="staff.html">staff page</a>, signs in with Google and types City Mall. He takes a photo of each floor plan and adds it.', "Each floor on his screen."),
("He marks the ways out", "He taps the gates, the stairs and the corridors on the picture. He uses the same name for Stairs A on every floor, and they join up by themselves.", "A list of anything he missed, such as a spot with only one way out."),
("The fire safety officer checks it", "She walks each way out with him. He types her name and publishes the map.", "Published. Visitors see this map now."),
("He prints the QR codes", "One for each spot. He sticks them next to the fire notices.", "A page that says Know your way out."),
("Priya scans the one in the food court", "Her phone shows the way out from right there, in words and on a map. There's no app to install.", "Take Stairs B down to Ground floor. Leave by Gate 2."),
("On a busy evening, Stairs B is blocked", "A guard taps Close next to Stairs B on his phone.", "The 3D view turns that staircase red and sends everyone to other stairs."),
("Priya's phone changes too", "Within about 25 seconds, the page on her phone shows another way out. Anyone who scans later sees the new way at once.", "Take Stairs A down to Ground floor."),
("Someone finds Gate 2 locked", "He taps Something is blocked on the map. His own phone shows another way at once. Vikram's screen shows the report, so he sends a guard to look and taps Close it.", "Gate 2 is locked, reported once. Nothing changes for others until Vikram says so.")]
W("index.html", head("CrowdHawk: when an exit closes, everyone sees another way out", "Mark the exits, stairs and corridors of your mall, hospital, hotel or venue in 3D. Visitors scan a QR code and see the open way out from where they stand.", home, peel + f'''<meta property="og:title" content="CrowdHawk: when an exit closes, everyone sees another way out">
<meta property="og:description" content="Visitors scan a QR code and see the open way out from where they stand. Close an exit, and it changes for everyone.">
<meta property="og:url" content="{SITE}">
<meta property="og:image" content="{SITE}media/og.png">
<meta name="twitter:card" content="summary_large_image">
''') + f'''<body>
{top('<a class="btn mini" href="staff.html">Staff sign-in</a>')}<main class="wide xl">
<section class="hero"><h1>When an exit is blocked, show everyone another way out</h1>
<p>Visitors scan a QR code and see the way out from where they stand. Close an exit or a staircase, and it changes for everyone.</p>
<div class="row"><a class="btn main big" href="staff.html">Map my building, free</a><button id="installBtn" class="big" hidden>Install on this device</button></div>
{note}</section>
<section class="peel" id="how"><div><p class="peel-kicker">How to use it</p><h2>Vikram looks after safety at a busy mall</h2><p class="peel-lead">On a holiday evening one staircase was closed, and the crowd stood at the lifts because nobody knew another way. Here is how he fixed it.</p><ol class="peel-steps">''' + "".join(f'<li><h3>{a}</h3><p>{b}</p><p class="peel-see"><b>You\'ll see:</b> {c}</p></li>' for a, b, c in steps) + f'''</ol><p class="peel-end">Visitors who looked at the map on a calm day already know their way on a bad one.</p></div></section>
<section id="video"><h2>Watch it in one minute</h2><p>From the floor plan to a blocked staircase. The mall and names in the video are made up. <a href="https://youtu.be/c7jTvVozeEg">Watch it on YouTube</a></p>
<video class="vid" controls playsinline preload="none" poster="media/crowdhawk-demo-poster.jpg"><source src="media/crowdhawk-demo.mp4" type="video/mp4"><track kind="captions" srclang="en" label="English" src="media/crowdhawk-demo.vtt">Your browser can't play this video.</video></section>
<section id="try"><h2>Try it: close something in this made-up mall</h2><div class="wide2"><div><div class="view"><canvas id="view" role="img" aria-label="A three-floor mall in 3D. The buttons and the list say the same."></canvas><div class="zoom"><button id="zout" aria-label="Smaller">−</button><button id="zin" aria-label="Bigger">+</button></div><p class="hint">Drag to turn it</p></div>{key}</div>
<div class="card"><label for="from" class="first">You are at</label><select id="from"></select><p class="muted small gap">Tap to close or open:</p><div class="chips" id="shut"></div><h3>Your way out</h3><ol class="steps go2" id="say" aria-live="polite"></ol></div></div></section>
<section><h2>What it takes off your mind</h2><div class="plans"><div class="card"><h3>"Which exits are open right now?"</h3><p>One screen shows every floor in 3D, with closed exits in red.</p></div><div class="card"><h3>"What if this staircase is blocked?"</h3><p>Close it and look. CrowdHawk warns you about any spot left without a way out.</p></div><div class="card"><h3>"Where does someone in a wheelchair go?"</h3><p>They see a door without steps, or the nearest safe waiting place.</p></div><div class="card"><h3>"Nobody reads the plan on the wall"</h3><p>A scan shows only their own way out, in a few words.</p></div><div class="card"><h3>"Who closed that gate?"</h3><p>Every change is kept with the time and the person.</p></div><div class="card"><h3>"A door was locked, and nobody told us"</h3><p>Anyone who scans can report a blocked or locked way. Staff check it before the map changes, so a prank can't send people the wrong way.</p></div><div class="card"><h3>"Visitors come to the wrong gate"</h3><p>Set a door's position, and they get directions to it in Google Maps or Apple Maps. Inside, CrowdHawk takes over.</p></div><div class="card"><h3>"The internet is down"</h3><p>A map opened before still opens on that phone, and says how old it is.</p></div></div></section>
<section class="peel" id="campus"><div><p class="peel-kicker">For tech campuses and research institutes</p><h2>Meera runs the lab building at a research park</h2><p class="peel-lead">Her building has 400 people, and its floor plan can't be public. Here's how she uses CrowdHawk.</p><ol class="peel-steps">
<li><h3>She brings in the floor plan</h3><p>Her maps team already has the building in Apple's indoor map format, called IMDF. She taps Import IMDF, and the floors, stairs and emergency exits come in. She draws the corridors, and the safety officer walks them with her.</p><p class="peel-see"><b>You'll see:</b> Found 4 floors, 6 doors to the outside and 2 staircases. Room names stay out.</p></li>
<li><h3>She makes the map private</h3><p>She types the institute's domain and ticks that she's allowed to map the building.</p><p class="peel-see"><b>You'll see:</b> Only people who work there can open it, with their work Google account.</p></li>
<li><h3>Arjun reports a blocked corridor</h3><p>Boxes are stacked in front of Stairs C. He scans the code on the wall and reports it.</p><p class="peel-see"><b>You'll see:</b> Another way out on his phone, and the report on Meera's screen.</p></li>
<li><h3>The alarm goes off</h3><p>Meera turns on Leave now. A visiting professor with no account scans a code.</p><p class="peel-see"><b>You'll see:</b> His way out. During Leave now, the map opens for everyone. It closes again when she ends it.</p></li></ol>
<p class="peel-end">Google Maps gets people to the building. CrowdHawk gets them out safely.</p></div></section>
<section id="campus-video"><h2>Watch the new features in 77 seconds</h2><p>Someone reports a blocked staircase in a private lab building. The building and names are made up. <a href="https://youtu.be/3SlwkLfvZjI">Watch it on YouTube</a></p>
<video class="vid" controls playsinline preload="none" poster="media/crowdhawk-campus-poster.jpg"><source src="media/crowdhawk-campus.mp4" type="video/mp4"><track kind="captions" srclang="en" label="English" src="media/crowdhawk-campus.vtt">Your browser can't play this video.</video></section>
<section class="card"><h2>What we won't do for a campus</h2><ul class="tips"><li>Copy a building's layout from Google Maps, Apple Maps or anywhere else. It comes from the building's own team.</li><li>Change anyone's way out from a report that nobody checked.</li><li>Map military or security sites, or any building without its owner's permission.</li><li>Track where employees are. CrowdHawk doesn't store who scanned, or where.</li></ul><p>Each building has its own map and its own Pro plan. If you have many buildings, or don't use Google accounts, email <a href="mailto:{MAIL}?subject=CrowdHawk%20campus">{MAIL}</a>. That's priced separately.</p></section>
<section class="warnbox"><h2>What it can't do</h2><p>{LIMITS}</p><p>Phones and networks can fail in an emergency, so keep your signs, lights and alarms working. CrowdHawk never sends anyone to a lift, and it doesn't count people yet.</p></section>
<section id="pricing"><h2>What it costs</h2><div class="plans">
<div class="card"><h3>Free</h3><p class="price">0</p><ul><li>2 floors</li><li>10 QR code spots</li><li>2 people, with you</li><li>3D view, closing exits and Leave now</li><li>Ways out without stairs</li><li>Reports from visitors, and directions to your doors</li></ul><a class="btn main" href="staff.html">Start free</a></div>
<div class="card"><h3>Pro</h3><p class="price"><span id="pm">$9.99</span> <small>a month + tax</small></p><p>or <b id="py">$99</b> a year + tax</p><ul><li>12 floors</li><li>300 QR code spots</li><li>25 people, with you</li><li>Everything in Free</li><li><a href="api.html">API</a>, so a fire panel or door sensor can close an exit</li><li><a href="#campus">Private maps</a> for offices, campuses and labs</li><li>Cancel any time</li></ul><a class="btn" href="staff.html#get-pro">Get Pro</a><p id="soon" class="small muted gap">Pro goes on sale soon.</p></div></div>
<p class="small muted gap">If Pro ends, your published map stays up and staff can still close exits. The dollar price is the standard price. In India it's the same amount in rupees: ₹928 a month or ₹9,194 a year, converted at about ₹92.87 to a dollar (26 December 2026). Prices don't include tax. Paddle.com takes the payment, adds GST, VAT or sales tax for your country and shows the total before you pay. In many countries, checkout shows the price in your own currency. These prices are for the basic version; changes you ask for are priced separately.</p></section>
<section class="card"><h2>Made for your building</h2><p>CrowdHawk can be customised on request to work with any database or system you use, both to read data and to write it back. That includes fire panels, door sensors and people counters.</p><p>Built for one building with up to 12 floors. Support for very large sites and crowds can be added on request.</p><p>Tell us what you need: <a href="mailto:{MAIL}?subject=CrowdHawk">{MAIL}</a></p></section>
<section class="card" id="share"><div class="row"><div class="qr"><img src="media/qr.svg" width="196" height="196" loading="lazy" alt="QR code that opens CrowdHawk"></div><div class="grow"><h2>Share CrowdHawk</h2><p>Point a phone camera at the code, or send the link.</p><p><a href="{SITE}">chetan864.github.io/crowdhawk</a></p><p><a class="btn mini" href="media/qr-card.png" download="crowdhawk-qr.png">Save as a picture</a></p></div></div></section>
<p class="card"><b>CrowdHawk is for sale.</b> If you would like to buy the whole app, email <a href="mailto:{MAIL}?subject=Buying%20CrowdHawk">{MAIL}</a>.</p>
</main>
{foot}<div id="toast" role="status" aria-live="polite"></div>
<script type="module" src="home.js?b={V}"></script>
</body>
</html>
''')

B = API + "/v1"; J = lambda o: html.escape(json.dumps(o, indent=2, ensure_ascii=False), quote=False)
curl = lambda m, p, b=None: html.escape(f'curl {"-X " + m + " " if m != "GET" else ""}{B}{p} \\\n  -H "Authorization: Bearer YOUR-KEY"' + (f' \\\n  -H "Content-Type: application/json" \\\n  -d \'{json.dumps(b)}\'' if b is not None else ""), quote=False)
state = lambda shut, now=False: {"place": "City Mall", "leave_now": now, "points": [{"id": "k7m2p9xq", "type": "exit", "name": "Gate 3", "floor": "Ground floor", "closed": shut}], "reports": []}
asteps = [("Make a key", 'On the <a href="staff.html">staff page</a>, under People and settings, Vikram makes a key called Fire panel.', "", "The key, once. He gives it to the engineer who looks after the fire panel."), ("See the exits", "The engineer asks for the exits and stairs on the published map.", curl("GET", "/place"), J(state(False))),
("Close one", "When the smoke sensor at Gate 3 goes off, the panel closes it. Every visitor's way out changes.", curl("POST", "/points/k7m2p9xq/close", {}), J(state(True))), ("Tell visitors to leave", "When the main alarm goes off, the panel turns on Leave now.", curl("POST", "/leave-now", {"on": True}), J(state(True, True)))]
rows = [("GET", "/place", "Exits, stairs, lifts and waiting places on the published map, which are closed, and what people reported"), ("POST", "/points/{id}/close", "Close a point. Closing it again changes nothing"), ("POST", "/points/{id}/open", "Open it again. Only do this when a person has checked it"), ("POST", "/leave-now", "Send <code>on</code> as <code>true</code> or <code>false</code>")]
W("api.html", head("CrowdHawk API: let your fire panel close an exit", "Close exits and show Leave now from your own building systems.", simple, peel) + f'''<body>
{top('<a class="btn mini" href="staff.html">Staff sign-in</a>')}<main class="wide">
<section class="hero"><h1>Let the building close its own exits</h1><p>A smoke sensor or fire panel can close an exit in CrowdHawk before anyone reaches for a phone.</p></section>
<section class="peel"><div><p class="peel-kicker">How to use it</p><h2>Vikram connects the fire panel</h2><ol class="peel-steps">''' + "".join(f'<li><h3>{a}</h3><p>{b}</p>' + (f'<pre>{c}</pre><p class="peel-see"><b>You\'ll see:</b></p><pre>{d}</pre></li>' if c else f'<p class="peel-see"><b>You\'ll see:</b> {d}</p></li>') for a, b, c, d in asteps) + f'''</ol></div></section>
<section class="card"><h2>Using Python?</h2><p>The free package does the same in one line:</p><pre>pip install crowdhawk</pre><pre>from crowdhawk import CrowdHawk
CrowdHawk().close("k7m2p9xq")</pre><p><a href="https://pypi.org/project/crowdhawk/">See it on PyPI</a>. It reads your key from the CROWDHAWK_KEY setting, so the key isn't in your code. <code>CrowdHawk().reports()</code> gives you what people reported (version 0.2.0 or later).</p></section>
<section class="card"><h2>Every address</h2><p>Put <code>{B}</code> in front. Send and receive JSON.</p><div class="scroll"><table><thead><tr><th>Type</th><th>Address</th><th>What it does</th></tr></thead><tbody>''' + "".join(f"<tr><td><code>{m}</code></td><td><code>{p}</code></td><td>{d}</td></tr>" for m, p, d in rows) + f'''</tbody></table></div></section>
<section class="card"><h2>Reports from people inside</h2><p>When someone reports a blocked way, it's in <code>reports</code> until your staff close it or say it's clear. Check every minute and pass it to the tool your team already watches. A person should always look before you close anything because of a report.</p><pre>''' + J({'reports': [{'point': 'k7m2p9xq', 'name': 'Gate 3', 'problem': 'blocked', 'times': 2, 'first': 1798286400000, 'last': 1798286520000}]}) + f'''</pre><p class="small muted">The problem is <code>blocked</code>, <code>locked</code> or <code>wrong</code> (the map is wrong there). Times are in milliseconds, UTC.</p></section>
<section class="card"><h2>When something goes wrong</h2><p>The answer has an <code>error</code> in plain words, and one of these numbers:</p><div class="scroll"><table><tbody><tr><td><code>400</code></td><td>Something you sent is wrong, such as closing a QR code spot</td></tr><tr><td><code>401</code></td><td>The key is wrong or was cancelled</td></tr><tr><td><code>403</code></td><td>The place doesn't have Pro, or the call came from a web page</td></tr><tr><td><code>404</code></td><td>That point isn't on the published map</td></tr><tr><td><code>409</code></td><td>No map is published yet</td></tr><tr><td><code>429</code></td><td>Too many calls. Wait a minute</td></tr></tbody></table></div></section>
<section class="card"><h2>Limits and safety</h2><ul class="tips"><li>The API is part of <a href="./#pricing">CrowdHawk Pro</a>: $9.99 a month or $99 a year (₹928 or ₹9,194 in India), plus tax.</li><li>Up to 3 keys, 60 calls a minute and 5,000 a day. Closing an exit and turning on Leave now still work past those limits, up to 600 calls a minute.</li><li>This is an extra help, not a life-safety link. Don't make your alarm wait for an answer, and don't remove anything your fire rules ask for.</li><li>A key can close and open exits, so keep it on your own server. Calls from web pages are refused.</li><li>We keep a scrambled fingerprint of each key, so we can't show it again.</li><li>Nothing is sent to an AI model. Treat names from the API as plain text in your own software.</li></ul></section>
<p>Need it to work with a certain fire panel or system? Email <a href="mailto:{MAIL}?subject=CrowdHawk%20API">{MAIL}</a>. That work is priced separately.</p>
</main>
{foot}</body>
</html>
''')

books = [("An exit or staircase is blocked", "Someone tells you, or you see it.", ["Open the staff page and tap Exits.", "Tap Close next to it. One tap is enough.", "Read the red box, if there is one. It names any spot with no way out left.", "Send staff to those spots."], "The exit is red in 3D, and it's listed first."),
("Someone reports a blocked way", "The Exits tab has a yellow box. You hear a short sound if the page is open.", ["Send someone to look. Until you act, the map doesn't change for anyone but the person who reported it.", "If it's blocked or locked, tap Close it.", "If it's fine, tap It's clear, then tap again.", "If the map is wrong there, fix it on the Map tab and publish again, then tap Done."], "The yellow box is gone. Keep the staff page open on a screen someone watches, because CrowdHawk doesn't send emails or texts."),
("It's safe to use again", "A person has walked it and says it's clear.", ["Tap Open again.", "Tap once more to confirm."], "It's green again."),
("Everyone must leave", "There's a fire or another emergency.", ["Sound the alarm and call the fire service first.", "On the Exits tab, tap Leave now, then tap again.", "Close any exit near the danger.", "When it's over, tap End “Leave now”."], "Open maps show a red Leave the building now."),
("A spot has no way out left", "The red box names it.", ["Send a staff member there now.", "Open another exit or a corridor if a person says it's safe.", "Tell people by announcement which way to go."], "The red box goes away when a way out is open."),
("The building changed", "A wall, shop or door moved.", ["Open the Map tab and change the points, or tap Change the picture.", "Fix anything marked ✕.", "Ask the fire safety officer to walk the ways out again.", "Type their name and publish."], "Visitors see the new map. Closed exits stay closed."),
("The map won't publish", "The button is grey, or there's a message.", ["Read the list above the button. Items marked ✕ must be fixed.", "“There is no way out from…” means the spot isn't joined to an exit. Tap Join, then the two points.", "“Changed in another window” means someone else has the map open. Reload the page."], "The button turns green."),
("Stairs don't join two floors", "The way out stops at the stairs.", ["Check the stairs have the same name on both floors.", "Check the floors are in order, lowest first."], "The dotted line between the floors shows in 3D."),
("A visitor sees an old map", "Their phone has no signal.", ["The page says how old the map is.", "Tell them to follow the exit signs and staff."], "It updates by itself when the signal is back."),
("The staff page says No connection", "You can't close an exit from this device.", ["Try mobile data, or another person's phone.", "Put a person at the blocked exit until it works."], "The message goes away."),
("Keep the map private", "Your office, campus or lab plan shouldn't be public. This needs Pro.", ["Open People and settings, and find Who can open the map.", "If your company uses Google Workspace, type its domain. If not, leave it empty.", "Tick the box, then tap Make the map private.", "Add other people by email.", "Check that your signs and staff are enough for visitors who can't open the map."], "A phone that isn't signed in sees This map is private. During Leave now, everyone who scans can open it."),
("Bring in a floor plan in Apple's format", "Your maps team has an IMDF file of the building.", ["Open the Map tab and tap Import IMDF.", "Choose the .zip file, then the building.", "Compare every door with the real building. The file may be old.", "Draw the corridors, and mark the QR code spots.", "Ask the fire safety officer to walk the ways out, then publish."], "Nothing in the list is marked ✕."),
("Give directions to a door", "Visitors arrive at the wrong side.", ["On the Map tab, tap the door.", "Stand outside that door with your phone and tap Use where I'm standing. Or type the position.", "Publish the map.", "On the QR codes tab, copy the link and send it before a visit."], "The link shows the door with buttons for Google Maps and Apple Maps."),
("Someone leaves your team", "They shouldn't close exits any more.", ["Open People and settings.", "Tap Remove next to their email, then tap again.", "If they had an API key, cancel it too.", "If your map is private, remove their email there as well. A company Google account stops working within 7 days of being closed."], "Their name is gone from the list."),
("Practise once a month", "Before you need it.", ["Close one staircase on a quiet morning.", "Scan three QR codes and walk where they send you.", "Open it again, and note anything that was wrong."], "You trust the map, and so does your team.")]
W("runbooks.html", head("CrowdHawk runbooks", "What to do, step by step, when something happens.", simple, peel) + f'''<body>
{top('<a class="btn mini" href="staff.html">Staff sign-in</a>')}<main class="rb-main"><h1>Runbooks</h1><p>Print this page and keep it where your security team sits.</p><nav class="rb-toc" aria-label="Contents"><ol>''' + "".join(f'<li><a href="#r{i}">{b[0]}</a></li>' for i, b in enumerate(books, 1)) + "</ol></nav>" + "".join(f'<article class="rb" id="r{i}"><h2><span class="rb-n">{i}</span>{t}</h2><p class="rb-when">{w}</p><ol>' + "".join(f"<li>{s}</li>" for s in st) + f'</ol><p class="rb-done"><b>Done when:</b> {d}</p></article>' for i, (t, w, st, d) in enumerate(books, 1)) + f'''<p class="rb-help">Still stuck? Email <a href="mailto:{MAIL}?subject=CrowdHawk%20help">{MAIL}</a>. This address isn't for emergencies.</p></main>
{foot}</body>
</html>
''')

W("privacy.html", head("Privacy · CrowdHawk", "What CrowdHawk keeps, and what it doesn't.", simple) + f'''<body>
{top()}<main class="wide"><h1>Privacy</h1><p class="muted">26 December 2026</p>
<section class="card"><h2>If you scan a QR code</h2><p>We don't ask who you are, and we don't store where you scanned or which way you went. Your phone keeps the last map, so it opens without internet. You can clear it in your browser's settings. If you tick “I can't use stairs”, that stays on your phone only.</p><p>If you report a blocked way, we keep the place, what's wrong, the time and how many times it was reported. We don't keep who sent it. To stop floods of reports, a scrambled form of your internet address is kept for up to two days. If you tap directions, Google Maps or Apple Maps opens and their own privacy rules apply.</p></section>
<section class="card"><h2>If the map is private</h2><p>You sign in with Google, so we keep your email address, your company's domain and when you last signed in. We don't record when you open the map or where you scan. We delete it 60 days after you last signed in. The owner sees the emails they added, not who opened the map. The map stays on your phone until you sign out or lose access. While Leave now is on, a private map opens for anyone who scans.</p></section>
<section class="card"><h2>If you're staff or an owner</h2><ul class="tips"><li>Your email address and a scrambled Google account number, so you can sign in and be added to a place.</li><li>Your place's name, floor pictures and map. Anyone with a QR code or link from your place can see the published map, unless you make it private. Don't mark things you want kept secret, such as cash rooms, even on a private map.</li><li>A record of who closed or opened what, for 400 days.</li><li>If you import an IMDF file, it's read on your device. We get a drawing of each floor, the doors, stairs and lifts, and the door positions. Room names stay with you.</li><li>For a private map, the emails you add. Add only people who should have access.</li></ul></section>
<section class="card"><h2>Who else handles data</h2><p>GitHub hosts these pages, and Cloudflare runs our server and database. Both see internet addresses as any host does, and Cloudflare keeps short technical logs. Google handles sign-in. Paddle handles payments as the seller, and we never see card numbers. We don't sell data, show ads or send anything to an AI model.</p></section>
<section class="card"><h2>Deleting it</h2><p>On the staff page, under People and settings, tap Delete my account and this place. The map, pictures and record go at once. Questions: <a href="mailto:{MAIL}?subject=CrowdHawk%20privacy">{MAIL}</a>.</p></section></main>
{foot}</body>
</html>
''')
W("terms.html", head("Terms and refunds · CrowdHawk", "The rules for using CrowdHawk.", simple) + f'''<body>
{top()}<main class="wide"><h1>Terms and refunds</h1><p class="muted">26 December 2026. A lawyer hasn't reviewed this page.</p>
<section class="card warnbox"><h2>Safety comes first</h2><p>{LIMITS}</p><ul class="tips"><li>You're responsible for the map being right, for walking the ways out, and for updating it when the building changes.</li><li>Mark only ways out that are allowed by your fire rules.</li><li>Phones, power and networks can fail. Your building must be safe without CrowdHawk.</li><li>Before you mark an exit open again, a person must check it.</li></ul></section>
<section class="card"><h2>Fair use</h2><p>Use it only for a building or event you're allowed to manage. For an office, campus, laboratory or other restricted place, you need the owner's permission to map it. Don't use it for military or security sites, and don't copy plans from Google Maps, Apple Maps or anyone else without the right to. Private maps limit who can open the map, but they aren't made for classified plans. Don't turn on Leave now or send reports as a joke or to mislead people. We may stop an account that puts people at risk.</p></section>
<section class="card"><h2>Paying and cancelling</h2><p>Pro is $9.99 a month or $99 a year (₹928 or ₹9,194 in India), plus tax. Paddle.com is the seller and takes the payment. It renews until you cancel, from the link in Paddle's email. After cancelling, Pro lasts to the end of the time you paid for. Your published map and closing exits keep working after that.</p><p><b>Refunds:</b> if Pro doesn't work as described and we can't fix it, or you were charged by mistake, email us within 14 days of the payment and it will be refunded. Otherwise payments aren't refunded, except where the law gives you that right. When a payment is refunded, Pro ends.</p></section>
<section class="card"><h2>What we promise</h2><p>We work to keep it running, but we can't promise it's always available or free of mistakes. As far as the law allows, we aren't liable for more than you paid in the last 12 months. Nothing here removes rights your law gives you.</p><p>Questions: <a href="mailto:{MAIL}?subject=CrowdHawk%20terms">{MAIL}</a></p></section></main>
{foot}</body>
</html>
''')
