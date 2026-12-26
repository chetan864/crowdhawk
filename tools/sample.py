# Draws the made-up mall used on the website: three floor plans and their points.
import json, os
D = os.path.dirname(os.path.dirname(os.path.abspath(__file__))) + "/"
def plan(shops, atrium, extra=""):
    o = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 620" width="1000" height="620"><rect width="1000" height="620" fill="#fff"/><rect x="6" y="6" width="988" height="608" fill="#f7f9f8" stroke="#33453b" stroke-width="10"/>']
    for x, y, w, h, n, c in shops:
        o.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="{c}" stroke="#5b6f64" stroke-width="3"/>')
        if n: o.append(f'<text x="{x+w/2}" y="{y+h/2+6}" font-family="Arial,sans-serif" font-size="19" fill="#3b4b42" text-anchor="middle">{n}</text>')
    o.append(f'<rect x="330" y="265" width="340" height="90" rx="45" fill="{"#e5efe9" if atrium == "Fountain" else "#fff"}" stroke="#5b6f64" stroke-width="3" {"" if atrium == "Fountain" else "stroke-dasharray=%s10 7%s" % (chr(34), chr(34))}/><text x="500" y="316" font-family="Arial,sans-serif" font-size="18" fill="#5b6f64" text-anchor="middle">{atrium}</text>{extra}</svg>')
    return "".join(o)
A, B, C, G = "#fdf1dc", "#e8effb", "#f6e7f1", "#e3f3ea"
def ring(top, bottom, left, right): 
    s = []
    for i, n in enumerate(top): x = [150, 330, 545, 725][i]; s.append((x, 11, [180, 130, 180, 125][i], 145, n, [A, B, C, G][i]))
    for i, n in enumerate(bottom): x = [150, 325, 545, 700][i]; s.append((x, 464, [175, 130, 155, 150][i], 145, n, [G, C, B, A][i]))
    s.append((11, 215, 105, 40, "", "#eef2f0")); s.append((884, 215, 105, 40, "", "#eef2f0"))
    s.append((200, 235, 95, 150, left, B)); s.append((705, 235, 95, 150, right, A)); return s
open(D + "media/plan-0.svg", "w").write(plan(ring(["Books", "Bakery", "Shoes", "Toys"], ["Pharmacy", "Phones", "Grocery", "Flowers"], "Café", "Kiosk"), "Fountain"))
open(D + "media/plan-1.svg", "w").write(plan(ring(["Sarees", "Watches", "Sports", "Jewels"], ["Salon", "Optics", "Kids", "Home"], "Bags", "Gifts"), "Open to below"))
open(D + "media/plan-2.svg", "w").write(plan(ring(["Cinema 1", "Snacks", "Cinema 2", "Arcade"], ["Pizza", "Dosa", "Noodles", "Juice"], "Seats", "Seats"), "Open to below"))
floors = [{"id": "gr00", "name": "Ground floor", "h": .62, "m": 90}, {"id": "fi00", "name": "First floor", "h": .62, "m": 90}, {"id": "se00", "name": "Second floor", "h": .62, "m": 90}]
pts, paths = [], []
def add(i, f, x, y, t, n="", **k): pts.append({"id": i, "f": f, "x": x / 1000, "y": y / 1000, "t": t, "n": n, **k}); return i
for k, f in enumerate(["gr00", "fi00", "se00"]):
    c = {n: add(f"c{n}{k}x", f, x, y, "path") for n, x, y in [("nw", 160, 195), ("n0", 500, 195), ("ne", 840, 195), ("ee", 840, 310), ("se", 840, 425), ("s0", 500, 425), ("sw", 160, 425), ("ww", 160, 310)]}
    o = ["nw", "n0", "ne", "ee", "se", "s0", "sw", "ww"]; paths += [[c[o[i]], c[o[(i + 1) % 8]]] for i in range(8)]
    for n, x, y, j in [("A", 75, 150, "nw"), ("B", 925, 470, "se"), ("C", 925, 150, "ne")]: paths.append([add(f"st{n.lower()}{k}", f, x, y, "stairs", "Stairs " + n), c[j]])
    paths.append([add(f"lif{k}", f, 500, 238, "lift", "Lift"), c["n0"]])
    if k: paths.append([add(f"ref{k}", f, 75, 470, "refuge", "Safe place " + str(k)), c["sw"]])
    if not k:
        for i, x, y, t, n, j, s in [("gat1", 22, 310, "entry", "Gate 1", "ww", 0), ("gat2", 978, 310, "entry", "Gate 2", "ee", 0), ("gat3", 500, 600, "exit", "Gate 3", "s0", 1), ("gat4", 502, 20, "exit", "Fire exit 4", "n0", 0)]: paths.append([add(i, f, x, y, t, n, **({"s": 1} if s else {})), c[j]])
    for i, x, y, n, j in [[("hlp0", 380, 425, "Help desk", "s0"), ("bak0", 640, 195, "Bakery corner", "n0")], [("wat1", 400, 195, "Watch shop", "n0"), ("kid1", 640, 425, "Kids shop", "s0")], [("foo2", 400, 425, "Food court", "s0"), ("cin2", 660, 195, "Cinema 2", "n0")]][k]:
        a = add(i, f, x, y, "spot", n); other = {("s0", True): "sw", ("s0", False): "se", ("n0", True): "nw", ("n0", False): "ne"}[(j, x < 500)]; paths.remove(next(p for p in paths if set(p) == {c[j], c[other]})); paths += [[a, c[j]], [a, c[other]]]
open(D + "sample.js", "w").write("// A made-up mall, so anyone can try the 3D view on the website.\nexport const SAMPLE = " + json.dumps({"floors": floors, "points": pts, "paths": paths}, separators=(",", ":")) + ";\nexport const PLANS = {gr00: \"media/plan-0.svg\", fi00: \"media/plan-1.svg\", se00: \"media/plan-2.svg\"};\n")
