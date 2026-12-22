"""No-key static checks for key storage, selected-folder writes, and scope boundaries."""
from pathlib import Path
import json

ROOT = Path(__file__).resolve().parents[1]
manifest = json.loads((ROOT / "manifest.json").read_text())
js = (ROOT / "popup.js").read_text()
html = (ROOT / "popup.html").read_text()
agent = (ROOT / "page-agent.js").read_text()
assert manifest["manifest_version"] == 3
assert set(manifest["permissions"]) == {"activeTab", "scripting"}
assert manifest["host_permissions"] == ["https://api.anthropic.com/*"]
assert "chrome.storage" not in js and "localStorage" not in js and "sessionStorage" not in js
assert "showDirectoryPicker" in js and "safePath" in js and "getFileHandle" in js
assert "https://api.anthropic.com/v1/models" in js and "https://api.anthropic.com/v1/messages" in js
assert js.count("anthropic-dangerous-direct-browser-access") == 2
assert "github" not in js.lower() and "github" not in manifest["description"].lower()
for rule in ("image-alt", "button-name", "label", "select-name", "link-name", "html-has-lang", "document-title"):
    assert rule in js and rule in agent, rule
assert "review" in html.lower() and "apply and verify" in html.lower()
assert (ROOT / "vendor/axe.min.js").stat().st_size > 100_000
assert html.index("verify.js") < html.index("popup.js")
print("static security/workflow checks passed (no API key required)")
