import json, pickle, threading
from http.server import BaseHTTPRequestHandler, HTTPServer

import pytest

import crowdhawk
from crowdhawk import CrowdHawk, CrowdHawkError

KEY = "chk_" + "x" * 43                      # made up
P = "k7m2p9xq"


@pytest.fixture
def api():
    seen, answers = [], []

    class H(BaseHTTPRequestHandler):
        def go(self):
            n = int(self.headers.get("Content-Length") or 0)
            seen.append((self.command, self.path, dict(self.headers), json.loads(self.rfile.read(n)) if n else None))
            status, body, headers = answers.pop(0) if answers else (200, {"ok": True}, {})
            raw = body if isinstance(body, bytes) else json.dumps(body).encode()
            self.send_response(status)
            for k, v in headers.items():
                self.send_header(k, v)
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)
        do_GET = do_POST = do_DELETE = go

        def log_message(self, *a):
            pass

    s = HTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=s.serve_forever, daemon=True).start()
    ch = CrowdHawk(KEY, url=f"http://127.0.0.1:{s.server_port}/v1", timeout=3)
    yield ch, seen, answers
    s.shutdown()
    s.server_close()


@pytest.mark.parametrize("do, method, path, body", [
    (lambda c: c.place(), "GET", "/v1/place", None),
    (lambda c: c.close(P), "POST", f"/v1/points/{P}/close", {}),
    (lambda c: c.open({"id": P}), "POST", f"/v1/points/{P}/open", {}),
    (lambda c: c.leave_now(True), "POST", "/v1/leave-now", {"on": True}),
    (lambda c: c.leave_now(False), "POST", "/v1/leave-now", {"on": False}),
])
def test_calls(api, do, method, path, body):
    ch, seen, _ = api
    do(ch)
    m, p, h, b = seen[0]
    assert (m, p, b) == (method, path, body)
    assert h["Authorization"] == "Bearer " + KEY and h["User-Agent"].startswith("crowdhawk-python/") and "Origin" not in h


def test_reports(api):
    ch, seen, answers = api
    answers += [(200, {"place": "City Mall"}, {}), (200, {"reports": [{"point": P}]}, {})]
    assert ch.reports() == [] and ch.reports() == [{"point": P}] and seen[0][:2] == ("GET", "/v1/place")


@pytest.mark.parametrize("bad", [1, 0, None, "false", "on"])
def test_leave_now_needs_true_or_false(api, bad):
    ch, seen, _ = api
    with pytest.raises(ValueError):
        ch.leave_now(bad)
    assert not seen


def test_errors(api):
    ch, seen, answers = api
    answers += [(409, {"error": "Publish the map first."}, {}), (502, b"<html>", {}), (200, b"[]", {})]
    with pytest.raises(CrowdHawkError, match="Publish the map") as e:
        ch.place()
    assert e.value.status == 409
    for status in (502, 200):
        with pytest.raises(CrowdHawkError, match="can't read") as e:
            ch.close(P)
        assert e.value.status == status
    assert len(seen) == 3                    # nothing is sent twice


def test_key_never_follows_a_redirect(api):
    ch, seen, answers = api
    answers.append((302, {}, {"Location": f"{ch._url}/elsewhere"}))
    with pytest.raises(CrowdHawkError) as e:
        ch.place()
    assert e.value.status == 302 and len(seen) == 1


def test_no_answer():
    ch = CrowdHawk(KEY, url="http://127.0.0.1:9", timeout=1)
    with pytest.raises(CrowdHawkError, match="may still have gone through") as e:
        ch.close(P)
    assert e.value.status == 0 and KEY not in str(e.value)


def test_cut_off(api):
    ch, _, answers = api
    answers.append((200, b"{}", {"Content-Length": "500"}))       # says 500 bytes, sends 2
    with pytest.raises(CrowdHawkError) as e:
        ch.place()
    assert e.value.status == 0


def test_key_stays_hidden(monkeypatch):
    ch = CrowdHawk(KEY)
    assert KEY not in repr(ch) + str(ch)
    with pytest.raises(TypeError):
        pickle.dumps(ch)
    monkeypatch.delenv("CROWDHAWK_KEY", raising=False)
    for bad in (None, "", "hello", KEY + "\r\nX-Evil: 1", "sk-" + "s" * 44):
        with pytest.raises(CrowdHawkError) as e:
            CrowdHawk(bad)
        assert not bad or bad not in str(e.value)
    monkeypatch.setenv("CROWDHAWK_KEY", KEY + "\n")
    CrowdHawk()


@pytest.mark.parametrize("url", ["http://example.com/v1", "http://localhost.example.com", "ftp://localhost", "file:///etc/passwd"])
def test_only_https(url):
    with pytest.raises(CrowdHawkError, match="https"):
        CrowdHawk(KEY, url=url)


@pytest.mark.parametrize("bad", ["", None, "../report", "k7m2p9xq/open", "K7M2P9XQ", "k7m2p9xq\n", {}])
def test_bad_ids(api, bad):
    ch, seen, _ = api
    with pytest.raises(ValueError):
        ch.close(bad)
    assert not seen


def test_command(monkeypatch, capsys):
    monkeypatch.setattr("sys.argv", ["crowdhawk"])
    monkeypatch.delenv("CROWDHAWK_KEY", raising=False)
    assert crowdhawk.main() == 1 and "CROWDHAWK_KEY" in capsys.readouterr().err
    monkeypatch.setenv("CROWDHAWK_KEY", KEY)
    monkeypatch.setattr(CrowdHawk, "place", lambda self: {"place": "City Mall", "leave_now": True, "points": [{"id": P, "name": "Gate\x1b[2J 3", "floor": "Ground floor", "closed": True}], "reports": [{"point": P, "name": "Gate\x1b[2J 3", "problem": "locked", "times": 2, "first": 1, "last": 2}]})
    assert crowdhawk.main() == 0
    out = capsys.readouterr().out
    assert "Ground floor: closed" in out and "LEAVE NOW is on" in out and "Gate[2J 3 is locked (2x)" in out and "\x1b" not in out and KEY not in out
