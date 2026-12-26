"""The package against the real CrowdHawk server code, run on this computer with a made-up mall. Needs Node 22+."""
import json, shutil, subprocess, urllib.request
from pathlib import Path

import pytest

from crowdhawk import CrowdHawk, CrowdHawkError

HERE = Path(__file__).parent
pytestmark = pytest.mark.skipif(not shutil.which("node") or not (HERE / "../../server/worker.js").exists(), reason="needs Node and the server code")


@pytest.fixture
def mall():
    p = subprocess.Popen(["node", str(HERE / "server.mjs")], stdout=subprocess.PIPE)
    info = json.loads(p.stdout.readline())
    info["base"] = f"http://127.0.0.1:{info['port']}"
    info["ch"] = CrowdHawk(info["key"], url=info["base"] + "/v1")
    info["seen"] = lambda: json.loads(urllib.request.urlopen(info["base"] + "/p/" + info["code"]).read())
    yield info
    p.kill()
    p.wait()
    p.stdout.close()


def said(status, do, *a):
    with pytest.raises(CrowdHawkError) as e:
        do(*a)
    assert e.value.status == status, e.value
    return str(e.value)


def test_a_smoke_sensor_closes_a_gate(mall):
    ch = mall["ch"]
    gate = next(x for x in ch.place()["points"] if x["name"] == "Gate 1")
    assert gate["closed"] is False and gate["floor"] == "Ground floor"
    for _ in range(2):                                   # closing it twice is safe
        now = ch.close(gate)
        assert [x["name"] for x in now["points"] if x["closed"]] == ["Gate 1"]
    assert mall["seen"]()["closed"] == [gate["id"]]      # what a visitor's phone gets
    assert ch.leave_now(True)["leave_now"] is True and mall["seen"]()["alarm"] is True
    assert ch.leave_now(False)["leave_now"] is False
    assert not any(x["closed"] for x in ch.open(gate["id"])["points"])


def test_someone_reports_a_blocked_gate(mall):
    ch = mall["ch"]
    assert ch.reports() == []
    for _ in range(2):
        urllib.request.urlopen(mall["base"] + "/report").read()
    (r,) = ch.reports()
    assert (r["name"], r["problem"], r["times"]) == ("Gate 1", "blocked", 2) and r["last"] >= r["first"] > 1.7e12
    assert mall["seen"]()["closed"] == []                # nothing changes for visitors before a person looks
    ch.close(r["point"])
    assert ch.reports() == []


def test_refusals(mall):
    ch = mall["ch"]
    said(404, ch.close, "zzzzzzzz")
    said(400, ch.close, "shop")                          # a QR code spot can't be closed
    said(401, CrowdHawk("chk_" + "x" * 43, url=mall["base"] + "/v1").place)
    urllib.request.urlopen(mall["base"] + "/free").read()
    assert "Pro" in said(403, ch.place)


def test_a_warning_still_works_after_too_many_calls(mall):
    ch = mall["ch"]
    for _ in range(60):
        ch.place()
    said(429, ch.place)
    assert ch.close("gate1")["points"] and ch.leave_now(True)["leave_now"]
