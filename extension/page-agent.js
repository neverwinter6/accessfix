(() => {
  if (window.__accessfixInstalled) return;
  window.__accessfixInstalled = true;
  const originals = new Map();
  let lastFindings = [];
  const supported = new Set(["image-alt", "button-name", "label", "select-name", "link-name", "html-has-lang", "document-title"]);
  const keyFor = (el, key) => `${key}:${el.__accessfixId || (el.__accessfixId = Math.random().toString(36).slice(2))}`;
  function remember(el, key) {
    const id = keyFor(el, key);
    if (!originals.has(id)) originals.set(id, { el, key, had: el.hasAttribute(key), value: el.getAttribute(key) });
  }
  function sourceHints(el) {
    const attrs = ["data-src", "data-file", "data-source", "data-component", "data-testid"];
    const hints = [];
    for (const attr of attrs) { const value = el.getAttribute(attr); if (value) hints.push(`${attr}=${value}`); }
    const reactSource = el.getAttribute("data-react-source");
    if (reactSource) hints.push(`data-react-source=${reactSource}`);
    return [...new Set(hints)].slice(0, 8);
  }
  function serializeIssue(rule, node) {
    let el = null;
    try { el = node.target?.length ? document.querySelector(node.target[0]) : null; } catch (_) {}
    const snippet = (node.html || el?.outerHTML || "").replace(/\s+/g, " ").slice(0, 1200);
    const visibleText = (el?.innerText || el?.textContent || "").replace(/\s+/g, " ").trim().slice(0, 300);
    return {
      id: rule.id, title: rule.help || rule.id, detail: (node.failureSummary || rule.description || "").replace(/\s+/g, " ").slice(0, 700),
      impact: rule.impact || "unknown", bestPractice: rule.tags.includes("best-practice"), target: (node.target || []).slice(0, 6), html: snippet,
      text: visibleText, sourceHints: el ? sourceHints(el) : [], supported: supported.has(rule.id), element: el
    };
  }
  async function scan() {
    if (!window.axe?.run) throw new Error("axe-core did not load; reload the extension and try again.");
    const results = await window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"] } });
    const out = [];
    for (const violation of results.violations) for (const node of violation.nodes) out.push(serializeIssue(violation, node));
    lastFindings = out;
    return { findings: out.map(({ element, ...issue }, index) => ({ ...issue, index })), passes: results.passes.length, incomplete: results.incomplete.length, url: location.href, title: document.title,
      elementCount: document.querySelectorAll("body *").length, compileError: !!document.querySelector("vite-error-overlay") };
  }
  function restore() {
    for (const { el, key, had, value } of [...originals.values()].reverse()) {
      if (!el.isConnected) continue;
      if (had) el.setAttribute(key, value); else el.removeAttribute(key);
    }
    originals.clear();
  }
  chrome.runtime.onMessage.addListener((message, _sender, respond) => {
    (async () => {
      if (message.action === "scan") return await scan();
      if (message.action === "highlight") {
        const issue = lastFindings[message.index];
        if (!issue?.element?.isConnected) return { ok: false };
        restore(); const el = issue.element; remember(el, "style"); el.scrollIntoView({ behavior: "smooth", block: "center", inline: "nearest" });
        el.style.setProperty("outline", "3px solid #087957", "important"); el.style.setProperty("outline-offset", "3px", "important"); return { ok: true };
      }
      return { error: "Unknown action" };
    })().then(respond, error => respond({ error: String(error?.message || error) }));
    return true;
  });
})();
