"""Browser smoke test for axe scanning and highlighting.

Install requirements with: python3 -m pip install -r requirements-test.txt
Run with: python3 -m playwright install chromium && python3 tests/smoke.py
"""
from pathlib import Path
import shutil
import json
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]

with sync_playwright() as playwright:
    chromium = shutil.which("chromium") or shutil.which("chromium-browser")
    options = {"headless": True, "args": ["--no-sandbox"]}
    if chromium:
        options["executable_path"] = chromium
    browser = playwright.chromium.launch(**options)
    page = browser.new_page()
    page.set_content("""<!doctype html><html><head><title></title></head><body>
      <h1>Contact us</h1>
      <img src="https://example.test/team-photo.jpg">
      <input id="email" placeholder="Email address"><input id="orphan"><select id="choice"><option>Choose</option></select><button></button><a href="/next"></a>
      <label for="name">Name</label><input id="name">
    </body></html>""")
    page.evaluate("window.chrome={runtime:{onMessage:{addListener(fn){window.__accessfixListener=fn}}}}")
    page.add_script_tag(path=str(ROOT / "vendor/axe.min.js"))
    page.add_script_tag(path=str(ROOT / "page-agent.js"))

    def message(action, index=None):
        return page.evaluate("""({action,index}) => new Promise(resolve =>
          window.__accessfixListener({action,index},{},resolve))""", {"action": action, "index": index})

    scan = message("scan")
    labels = [finding["id"] for finding in scan["findings"]]
    expected = {"image-alt", "button-name", "link-name", "label", "html-has-lang", "document-title"}
    assert expected.issubset(labels), {"expected": sorted(expected), "found": labels}
    assert all("supported" in finding for finding in scan["findings"])

    image_index = next(i for i, finding in enumerate(scan["findings"]) if finding["id"] == "image-alt")
    assert message("highlight", image_index)["ok"]
    assert "outline" in page.locator("img").get_attribute("style")

    link_index = next(i for i, finding in enumerate(scan["findings"]) if finding["id"] == "link-name")
    assert message("highlight", link_index)["ok"]
    assert page.locator("img").get_attribute("style") is None, "the previous highlight must be removed"
    assert "error" in message("fix"), "the extension must not change the page itself"
    print(json.dumps({"result": "passed", "axe_rule_ids": labels, "highlight": "passed"}, indent=2))
    browser.close()
