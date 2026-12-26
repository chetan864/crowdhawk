"""Let your own building systems close an exit in CrowdHawk.

    from crowdhawk import CrowdHawk
    ch = CrowdHawk()                # reads your key from CROWDHAWK_KEY
    ch.close("k7m2p9xq")            # every visitor's way out changes

It's an extra help, not a life-safety link: never make an alarm wait for it.

API reference: https://chetan864.github.io/crowdhawk/api.html
"""
import http.client
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request

__version__ = "0.2.0"
__all__ = ["CrowdHawk", "CrowdHawkError"]

API = "https://crowdhawk-api.chetan-vs9202.workers.dev/v1"
_KEY = re.compile(r"chk_[A-Za-z0-9_-]{43}")


class CrowdHawkError(Exception):
    """The API said no, or couldn't be reached.

    `status` is the HTTP number: 400, 401, 403, 404, 409 or 429. It's 0 when there was no answer.
    """

    def __init__(self, message, status=0):
        super().__init__(message)
        self.status = status


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    # A redirect could carry the key to another address, so none is followed.
    def redirect_request(self, *args, **kwargs):
        return None


class CrowdHawk:
    """One place's exits. Every method returns plain dicts, as the API sends them."""

    def __init__(self, key=None, *, url=API, timeout=15):
        key = (key or os.environ.get("CROWDHAWK_KEY") or "").strip()
        if not key:
            raise CrowdHawkError("No API key. Set CROWDHAWK_KEY, or make a key on the staff page: https://chetan864.github.io/crowdhawk/staff.html")
        if not _KEY.fullmatch(key):
            raise CrowdHawkError("This doesn't look like a CrowdHawk API key. It starts with chk_ and has 47 characters.")
        parts = urllib.parse.urlsplit(url)
        if parts.scheme != "https" and not (parts.scheme == "http" and parts.hostname in ("localhost", "127.0.0.1", "::1")):
            raise CrowdHawkError("The address must start with https://, so nobody can read your key on the way.")
        self.__key, self._url, self._timeout = key, url.rstrip("/"), timeout
        self._open = urllib.request.build_opener(_NoRedirect).open

    def __repr__(self):
        return "<CrowdHawk key=hidden>"

    def __getstate__(self):
        raise TypeError("A CrowdHawk client can't be saved or copied, because it holds your key.")

    def _call(self, method, path, body=None, query=None):
        query = {k: v for k, v in (query or {}).items() if v is not None}
        url = self._url + path + ("?" + urllib.parse.urlencode(query) if query else "")
        headers = {"Authorization": "Bearer " + self.__key, "Accept": "application/json", "User-Agent": "crowdhawk-python/" + __version__}
        data = None
        if method == "POST":
            data = json.dumps({k: v for k, v in (body or {}).items() if v is not None}).encode()
            headers["Content-Type"] = "application/json"
        status, raw, why = 0, b"", None
        try:
            with self._open(urllib.request.Request(url, data, headers, method=method), timeout=self._timeout) as r:
                status, raw = r.status, r.read()
        except urllib.error.HTTPError as e:
            with e:
                status, raw = e.code, e.read()
        except (OSError, http.client.HTTPException) as e:
            why = getattr(e, "reason", None) or e
        if why is not None:
            hint = "" if method == "GET" else " It may still have gone through. Sending it again is safe."
            raise CrowdHawkError(f"Couldn't reach CrowdHawk: {why}.{hint}")
        try:
            answer = json.loads(raw)
        except ValueError:
            answer = None
        if status >= 300 or not isinstance(answer, dict):
            message = answer.get("error") if isinstance(answer, dict) else None
            raise CrowdHawkError(str(message or f"CrowdHawk sent an answer this package can't read (HTTP {status})."), status)
        return answer

    # ----- each of these returns the whole place, as it is now (reports() returns a list) -----
    def place(self):
        """The published map's exits, stairs, lifts and waiting places, which are closed, and what people reported."""
        return self._call("GET", "/place")

    def reports(self):
        """What people inside reported, newest first, until staff close it or say it's clear.

        Each one has `point`, `name`, `problem` ("blocked", "locked" or "wrong"), `times`, `first` and `last`
        (milliseconds, UTC). Nobody has checked these yet, so send a person to look before you close anything.
        """
        return self._call("GET", "/place").get("reports") or []

    def close(self, point):
        """Close an exit, a staircase or another point. Closing it again changes nothing."""
        return self._call("POST", f"/points/{_id(point)}/close")

    def open(self, point):
        """Open it again. Only do this when a person has checked it."""
        return self._call("POST", f"/points/{_id(point)}/open")

    def leave_now(self, on):
        """Show "Leave the building now" on every open map (True), or take it down (False)."""
        if not isinstance(on, bool):
            raise ValueError("Say leave_now(True) or leave_now(False).")
        return self._call("POST", "/leave-now", {"on": on})


def _id(x):
    x = x.get("id") if isinstance(x, dict) else x
    if not isinstance(x, str) or not re.fullmatch(r"[a-z0-9]{4,12}", x):
        raise ValueError("Give a point's id, or the point you got from place().")
    return x


def main():
    """`crowdhawk` in a terminal: checks your key and lists your exits and reports. It never closes or opens anything."""
    if len(sys.argv) > 1:                       # a key typed here would stay in the terminal's history
        print("crowdhawk " + __version__ if sys.argv[1] in ("-V", "--version") else "Set CROWDHAWK_KEY to your API key, then run: crowdhawk\nIt checks the key, and lists your exits and any reports.")
        return 0
    try:
        p = CrowdHawk().place()
    except CrowdHawkError as e:
        print(e, file=sys.stderr)
        return 1
    # Control characters are dropped, so a name can't change what the terminal shows.
    plain = lambda s: "".join(c for c in str(s) if c.isprintable())
    print(f"Your key works. {plain(p['place'])}:" + (" LEAVE NOW is on." if p["leave_now"] else ""))
    for x in p["points"]:
        print(f"  {plain(x['id'])}  {plain(x['name'])}, {plain(x['floor'])}: " + ("closed" if x["closed"] else "open"))
    says = {"blocked": "is blocked", "locked": "is locked", "wrong": "doesn't match the map"}
    for r in p.get("reports") or []:
        print(f"  Reported, not checked yet: {plain(r['name'])} {says.get(r['problem'], plain(r['problem']))} ({plain(r['times'])}x)")
    if not p["points"]:
        print("  No map is published yet.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
