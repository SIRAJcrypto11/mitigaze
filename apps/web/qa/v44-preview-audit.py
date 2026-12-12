"""v4.4 preview audit: screenshots + console/overflow checks at 360/390/768/1440 px.
Run: /home/box/.local/share/playwright-venv/bin/python qa/v44-preview-audit.py [base_url]
"""
import json
import sys
from playwright.sync_api import sync_playwright

BASE = (sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:3111").rstrip("/")
OUT = "/workspace/hermes-shots/mitigaze"
PAGES = [("/", "home"), ("/sistem-hidup/", "sistem"), ("/updates/", "updates"), ("/alerts/", "alerts")]
VIEWS = [(360, 800, "360"), (390, 844, "390"), (768, 1024, "768"), (1440, 1000, "1440")]

report = []
with sync_playwright() as p:
    browser = p.chromium.launch()
    for path, name in PAGES:
        for w, h, tag in VIEWS:
            ctx = browser.new_context(viewport={"width": w, "height": h}, device_scale_factor=1)
            ctx.add_init_script("try{localStorage.setItem('mg:tour-done','1');localStorage.setItem('mg:onboarded','1')}catch(e){}")
            page = ctx.new_page()
            errs, failed = [], []
            page.on("console", lambda m: errs.append(m.text[:180]) if m.type == "error" else None)
            page.on("pageerror", lambda e: errs.append("PE " + str(e)[:180]))
            page.on("requestfailed", lambda r: failed.append(r.url[:120]))
            page.goto(BASE + path, wait_until="domcontentloaded", timeout=45000)
            page.wait_for_timeout(6500)
            overflow = page.evaluate("document.documentElement.scrollWidth > window.innerWidth + 1")
            shot = f"{OUT}/v44-{name}-{tag}.png"
            page.screenshot(path=shot)
            report.append({"page": name, "w": w, "overflow": overflow, "errors": errs[:5], "failed": failed[:5], "shot": shot})
            ctx.close()
    browser.close()

bad = [r for r in report if r["overflow"] or r["errors"]]
print(json.dumps({"checked": len(report), "problems": len(bad), "detail": bad or "clean"}, indent=1))
