# CrowdHawk for Python

**Let the building close its own exits.** A smoke sensor, fire panel or door contact closes an exit in CrowdHawk, and every visitor's phone shows another way out.

[Website](https://chetan864.github.io/crowdhawk/) · [Watch it in one minute](https://youtu.be/c7jTvVozeEg) · [API reference](https://chetan864.github.io/crowdhawk/api.html)

```bash
pip install crowdhawk
```

This package is free. It connects to CrowdHawk's online service, and the place needs [CrowdHawk Pro](https://chetan864.github.io/crowdhawk/#pricing): $9.99 a month or $99 a year (₹928 or ₹9,194 in India), plus tax.

> **An extra help, not a life-safety link.** CrowdHawk works alongside fire alarms, exit signs, trained staff and your evacuation plan. It doesn't replace them. Never make an alarm wait for this package, and don't remove anything your fire rules ask for.

## How to use it: Vikram connects the fire panel

**1. Make a key.** On the [staff page](https://chetan864.github.io/crowdhawk/staff.html), under People and settings, Vikram makes a key called Fire panel. He keeps it in a setting on the computer, not in the code:

```bash
export CROWDHAWK_KEY="your key"            # Mac and Linux
$env:CROWDHAWK_KEY = "your key"            # Windows PowerShell
```

**2. Check it.** Run `crowdhawk` in a terminal. It only reads, and never closes anything:

```text
Your key works. City Mall:
  k7m2p9xq  Gate 3, Ground floor: open
```

**3. Use it.** The sensor at Gate 3 goes off:

```python
from crowdhawk import CrowdHawk, CrowdHawkError

ch = CrowdHawk()                     # reads CROWDHAWK_KEY

def smoke_at_gate_3():               # sound the alarm first, then call this
    try:
        ch.close("k7m2p9xq")         # every visitor's way out changes
    except CrowdHawkError as e:
        print("Not closed in CrowdHawk:", e)      # tell a person, who can close it on the staff page
```

## Hear about blocked exits

Anyone in the building can scan a QR code and report a blocked or locked way. Check once a minute, and tell the people who can go and look:

```python
import time
from crowdhawk import CrowdHawk, CrowdHawkError

ch, told = CrowdHawk(), {}
while True:
    try:
        for r in ch.reports():
            if told.get((r["point"], r["problem"])) != r["last"]:
                told[r["point"], r["problem"]] = r["last"]
                print(f"Please check {r['name']}: {r['problem']}")      # send it to your team's chat instead
    except CrowdHawkError as e:
        print("Couldn't check:", e)
    time.sleep(60)
```

A person should always look before anything is closed. A report changes nobody else's way out by itself.

## Everything it can do

| Call | What it does |
|---|---|
| `ch.place()` | The exits, stairs, lifts and waiting places, which are closed, and what people reported |
| `ch.reports()` | Only the reports: `point`, `name`, `problem` (`blocked`, `locked` or `wrong`), `times`, `first` and `last` |
| `ch.close(point)` | Close one. Closing it again changes nothing |
| `ch.open(point)` | Open it again. Only do this when a person has checked it |
| `ch.leave_now(True)` | Show "Leave the building now" on every open map. `False` takes it down |

`point` is an id, or a point from `place()`. Each call returns the whole place as it is now, except `reports()`, which returns a list. `first` and `last` are in milliseconds, UTC.

## When something goes wrong

A `CrowdHawkError` has a plain message and a `status`: 400 for something that can't be closed, 401 for a wrong key, 403 without Pro, 404 for an unknown point, 409 when no map is published, 429 for too many calls, and 0 when CrowdHawk couldn't be reached.

The package waits up to 15 seconds for an answer and never repeats a call by itself. Every call is safe to send again. Reading and opening are limited to 60 calls a minute and 5,000 a day; closing an exit and turning on Leave now still work past those limits, up to 600 calls a minute.

## Keeping your key safe

- **No keys are in this package.** Yours stays on your computer and is sent only to CrowdHawk, over https. It isn't printed in errors or shown when you print the client.
- **Keep the key on your own server.** It can close and open exits. Don't put it in a web page or a public repository. If it gets out, cancel it on the staff page and make a new one.
- **The package stores nothing and tracks nothing.** It needs no other packages.
- **Names are plain text.** If you pass one to an AI model, never let it act as an instruction.

## Good to know

CrowdHawk is built for one building with up to 12 floors; support for very large sites can be added on request. It can also be customised to read from or write to any database, fire panel or system you use, priced separately. Contact details are on the [website](https://chetan864.github.io/crowdhawk/).

Suggestions are welcome in [issues](https://github.com/chetan864/crowdhawk/issues). The whole CrowdHawk app is for sale.

MIT licence, for this package. The CrowdHawk service has its own [terms](https://chetan864.github.io/crowdhawk/terms.html).
