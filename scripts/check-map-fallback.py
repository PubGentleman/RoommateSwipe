#!/usr/bin/env python3
"""Verify Mapbox fallback in a local web export.

Usage: python3 scripts/check-map-fallback.py /path/to/web-export [/path/to/screenshots]
The export must have been built with EXPO_PUBLIC_MAPBOX_TOKEN.
"""
import json
import os
import re
import sys
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright

if len(sys.argv) < 2:
    sys.exit(__doc__)
EXPORT = os.path.abspath(sys.argv[1])
OUT = os.path.abspath(sys.argv[2] if len(sys.argv) > 2 else "map-fallback-screenshots")
LISTING = os.environ.get("RHOME_TEST_LISTING", "dc603f17-0448-4a92-9101-88bb612c8353")
os.makedirs(OUT, exist_ok=True)


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=EXPORT, **kwargs)

    def do_GET(self):
        path = self.path.split("?", 1)[0]
        if path != "/" and not os.path.exists(os.path.join(EXPORT, path.lstrip("/"))):
            self.path = "/index.html"
        super().do_GET()

    def log_message(self, *args):
        pass


server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
threading.Thread(target=server.serve_forever, daemon=True).start()
BASE = "http://127.0.0.1:%d" % server.server_address[1]
results = []

try:
    with sync_playwright() as p:
        executable = os.environ.get("CHROME_PATH")
        if not executable and os.path.exists("/usr/bin/google-chrome"):
            executable = "/usr/bin/google-chrome"
        browser = p.chromium.launch(headless=True, **({"executable_path": executable} if executable else {}))
        for width in (390, 1440):
            for mode in ("abort", "timeout", "http500", "http403", "healthy"):
                if mode not in ("abort", "timeout") and width != 390:
                    continue
                for surface in ("places", "minimap"):
                    ctx = browser.new_context(
                        viewport={"width": width, "height": 844 if width == 390 else 900},
                        device_scale_factor=1,
                        is_mobile=width == 390,
                        has_touch=width == 390,
                    )
                    page = ctx.new_page()
                    counts = {"blocked": 0, "osm200": 0, "mapbox200": 0}
                    held = []

                    def intercept(route):
                        if mode == "healthy":
                            route.continue_()
                            return
                        counts["blocked"] += 1
                        if mode == "abort":
                            route.abort()
                        elif mode == "timeout":
                            held.append(route)
                        else:
                            route.fulfill(
                                status=500 if mode == "http500" else 403,
                                headers={"Access-Control-Allow-Origin": "*"},
                                body="error",
                            )

                    ctx.route(re.compile(r"^https://api\.mapbox\.com/"), intercept)

                    def response(r):
                        if "tile.openstreetmap.org/" in r.url and r.status == 200:
                            counts["osm200"] += 1
                        if "api.mapbox.com/" in r.url and r.status == 200:
                            counts["mapbox200"] += 1

                    page.on("response", response)
                    result = {"width": width, "mode": mode, "surface": surface}
                    try:
                        if surface == "places":
                            page.goto(BASE + "/discover", wait_until="domcontentloaded", timeout=60000)
                            toggle = page.locator('[data-testid="places-map-toggle"]:visible').first
                            toggle.wait_for(timeout=30000)
                            if not page.locator(".leaflet-container:visible").count():
                                toggle.click()
                            selector = ".leaflet-container"
                        else:
                            page.goto(BASE + "/l/" + LISTING, wait_until="domcontentloaded", timeout=60000)
                            selector = '[data-testid="location-minimap"]'
                        loc = page.locator(selector + ":visible").first
                        loc.wait_for(timeout=30000)
                        loc.scroll_into_view_if_needed()
                        host = "api.mapbox.com" if mode == "healthy" else "tile.openstreetmap.org"
                        page.wait_for_function(
                            """([s, host]) => [...document.querySelectorAll(s + ' img')]
                              .some(i => (i.currentSrc || i.src).includes(host) && i.complete && i.naturalWidth > 0)""",
                            arg=[selector, host],
                            timeout=15000,
                        )
                        page.wait_for_timeout(4500 if mode == "healthy" else 800)
                        rendered = page.evaluate(
                            """s => {
                              const imgs=[...document.querySelectorAll(s+' img')].filter(i=>i.complete&&i.naturalWidth>0);
                              return {
                                osm:imgs.filter(i=>(i.currentSrc||i.src).includes('tile.openstreetmap.org')).length,
                                mapbox:imgs.filter(i=>(i.currentSrc||i.src).includes('api.mapbox.com')).length
                              };
                            }""",
                            selector,
                        )
                        if mode == "healthy":
                            ok = rendered["mapbox"] > 0 and rendered["osm"] == 0
                        else:
                            ok = counts["blocked"] > 0 and counts["osm200"] > 0 and rendered["osm"] > 0 and rendered["mapbox"] == 0
                        shot = os.path.join(OUT, f"{mode}-{surface}-{width}.png")
                        if surface == "minimap":
                            page.locator('[data-testid="minimap-map"]:visible').first.screenshot(path=shot)
                        else:
                            page.screenshot(path=shot)
                        result.update(ok=ok, rendered=rendered, screenshot=shot, **counts)
                    except Exception as e:
                        result.update(ok=False, error=str(e).split("access_token=")[0][:500], **counts)
                    results.append(result)
                    print(json.dumps(result), flush=True)
                    for route in held:
                        try:
                            route.abort()
                        except Exception:
                            pass
                    ctx.close()
        browser.close()
finally:
    server.shutdown()

with open(os.path.join(OUT, "results.json"), "w") as f:
    json.dump(results, f, indent=2)
sys.exit(0 if results and all(r["ok"] for r in results) else 1)
