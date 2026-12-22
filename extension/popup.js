const $ = id => document.getElementById(id);
const FIXABLE = new Set(["image-alt", "button-name", "label", "select-name", "link-name", "html-has-lang", "document-title"]);
const SOURCE_EXT = /\.(?:html?|[cm]?[jt]sx?|vue|svelte|astro|php|twig|njk|hbs|handlebars|ejs|erb|liquid)$/i;
let tabId, directory = null, latest = [], proposed = [], recordedEdits = [], reviewState = "none", sourceFiles = [], hasScan = false;
// lastScan: latest result. baseline: the scan before the first applied edit. applied: path -> original and written text.
let lastScan = null, baseline = null, comparison = null;
const applied = new Map();

function status(id, text, bad = false) { const el = $(id); el.textContent = text; el.classList.toggle("error", bad); }
function safePath(path) {
  if (typeof path !== "string" || !path || path.startsWith("/") || path.includes("\\") || path.split("/").some(x => !x || x === "." || x === "..")) throw new Error(`Unsafe project path: ${path}`);
  return path;
}
async function setFolder(handle) {
  proposed = []; recordedEdits = []; reviewState = "none"; $("review-panel").classList.add("hidden");
  applied.clear(); baseline = null; showComparison(null);
  directory = handle;
  const permission = await directory.queryPermission({ mode: "readwrite" });
  if (permission !== "granted") {
    const granted = await directory.requestPermission({ mode: "readwrite" });
    if (granted !== "granted") throw new Error("Read/write access was not granted for the selected folder.");
  }
  status("folder-label", `Selected: ${directory.name} (browser-granted folder access)`);
  await saveHandle(directory);
  refreshButtons();
}
function dbOpen() {
  return new Promise((resolve, reject) => { const req = indexedDB.open("accessfix-local", 1); req.onupgradeneeded = () => req.result.createObjectStore("handles"); req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); });
}
async function saveHandle(handle) { const db = await dbOpen(); await new Promise((resolve, reject) => { const tx = db.transaction("handles", "readwrite"); tx.objectStore("handles").put(handle, "project"); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); }); db.close(); }
async function restoreHandle() {
  try {
    const db = await dbOpen(); const handle = await new Promise((resolve, reject) => { const req = db.transaction("handles").objectStore("handles").get("project"); req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); }); db.close();
    if (handle) await setFolder(handle);
  } catch (e) { status("folder-label", "Choose project folder to grant access: " + (e.message || e)); }
}
async function chooseFolder() {
  if (!window.showDirectoryPicker) { status("folder-label", "This browser does not expose the directory picker. Use a current Chromium browser.", true); return; }
  try { const handle = await window.showDirectoryPicker({ id: "accessfix-project", mode: "readwrite" }); await setFolder(handle); }
  catch (e) { if (e.name !== "AbortError") status("folder-label", e.message || String(e), true); }
}
async function getTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !/^https?:/.test(tab.url || "")) throw new Error("Open an HTTP(S) local development page. Chrome blocks extension scripts on some internal pages and file:// pages.");
  tabId = tab.id; $("page-label").textContent = `${new URL(tab.url).hostname} — ${tab.url}`;
}
async function send(action, index) {
  await chrome.scripting.executeScript({ target: { tabId }, files: ["vendor/axe.min.js", "page-agent.js"] });
  const result = await chrome.tabs.sendMessage(tabId, { action, index });
  if (result?.error) throw new Error(result.error);
  return result;
}
function refreshButtons() {
  const key = $("api-key").value.trim(), model = $("model").value;
  $("generate").disabled = !(directory && key && model && latest.some(x => x.supported));
  $("verify").disabled = !directory || !hasScan;
}
function showFindings(items) {
  hasScan = true;
  latest = items;
  $("count").textContent = String(items.length);
  const list = $("findings"); list.replaceChildren();
  if (!items.length) { const li = document.createElement("li"); li.className = "empty"; li.textContent = "No axe violations detected in the configured WCAG and best-practice rules."; list.append(li); }
  for (const item of items) {
    const li = document.createElement("li"); li.className = "finding";
    const title = document.createElement("span"); title.className = "title"; title.textContent = `${item.title} · ${item.impact}`;
    const detail = document.createElement("span"); detail.className = "detail"; detail.textContent = `${item.id}: ${item.detail || "No additional detail."} ${(item.target || []).join(" → ")}`;
    const tag = document.createElement("span"); tag.className = `tag ${item.supported ? "" : "report"}`; tag.textContent = item.supported ? "SOURCE FIX RULE" : "REPORT ONLY";
    const locate = document.createElement("button"); locate.className = "locate"; locate.type = "button"; locate.textContent = "Show on page";
    locate.addEventListener("click", async () => { try { await send("highlight", item.index); locate.textContent = "Highlighted"; } catch (e) { locate.textContent = e.message || "Could not locate"; } });
    li.append(title, detail, tag, locate); list.append(li);
  }
  const supported = items.filter(x => x.supported).length;
  $("summary").querySelector("strong").textContent = items.length ? `${items.length} axe finding${items.length === 1 ? "" : "s"}` : "No axe violations detected";
  $("summary").querySelector("span").textContent = `${supported} supported source-fix node(s); ${items.length - supported} report-only node(s). Scan includes axe rule results, not a conformance certification.`;
  refreshButtons();
}
async function scan() {
  if (proposed.length) reviewState = "invalidated by a new scan";
  proposed = []; $("review-panel").classList.add("hidden");
  $("scan").disabled = true; $("summary").querySelector("strong").textContent = "Scanning with axe-core…";
  try { await getTab(); const result = await send("scan"); lastScan = result; showFindings(result.findings || []); status("page-label", `Scanned ${result.url} · ${result.passes} axe rules passed · ${result.incomplete} need manual review`); }
  catch (e) { $("summary").querySelector("strong").textContent = "Unable to scan this tab"; $("summary").querySelector("span").textContent = e.message || String(e); }
  finally { $("scan").disabled = false; }
}
async function loadAnthropicModels() {
  const key = $("api-key").value.trim(); if (!key) { status("api-status", "Enter your Anthropic API key first; model IDs are fetched from Anthropic after key entry.", true); return; }
  $("load-models").disabled = true; status("api-status", "Requesting available models from Anthropic…");
  try {
    const res = await fetch("https://api.anthropic.com/v1/models?limit=1000", { headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "anthropic-dangerous-direct-browser-access":"true" } });
    const data = await res.json(); if (!res.ok) throw new Error(data?.error?.message || `Anthropic returned HTTP ${res.status}`);
    const models = (data.data || []).filter(m => m.id && /claude/i.test(m.id));
    if (!models.length) throw new Error("No Claude models were returned for this API key.");
    const select = $("model"); select.replaceChildren();
    models.sort((a,b) => (b.created_at || "").localeCompare(a.created_at || "") || a.id.localeCompare(b.id));
    for (const m of models) { const option = document.createElement("option"); option.value = m.id; option.textContent = `${m.display_name || m.id} (${m.id})`; select.append(option); }
    const sonnet = models.find(m => /sonnet/i.test(m.id)); if (sonnet) select.value = sonnet.id;
    select.disabled = false; status("api-status", `${models.length} Claude model(s) loaded. Key exists only in this popup's memory; reopening requires re-entry.`);
  } catch (e) { status("api-status", `${e.message || e}. Check the key, API access, or network.`, true); }
  finally { $("load-models").disabled = false; refreshButtons(); }
}
async function walk(handle, prefix = "", out = []) {
  for await (const entry of handle.values()) {
    const path = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.kind === "directory") { if (["node_modules", ".git", "dist", "build", ".next", "vendor"].includes(entry.name)) continue; await walk(entry, path, out); }
    else if (entry.kind === "file" && SOURCE_EXT.test(entry.name) && out.length < 1200) out.push({ path, handle: entry });
  }
  return out;
}
async function getSourceFiles() {
  const entries = await walk(directory); const files = []; let scannedChars = 0;
  for (const item of entries) {
    if (files.length >= 500 || scannedChars >= 12000000) break;
    const file = await item.handle.getFile(); if (file.size > 350000) continue;
    const text = await file.text(); if (text.includes("\u0000")) continue;
    scannedChars += text.length; files.push({ path: item.path, text, handle: item.handle });
  }
  sourceFiles = files; return files;
}
function rankFiles(issue, files) {
  const hints = (issue.sourceHints || []).map(x => x.split("=").slice(1).join("=").replace(/\\/g, "/").replace(/(:\d+)+$/, "").toLowerCase()).filter(Boolean);
  const selector = (issue.target || []).join(" ").replace(/[#.[\]"']/g, " ").toLowerCase();
  const snippet = (issue.html || "").toLowerCase().replace(/\s+/g, " ").trim().slice(0, 400);
  const terms = `${issue.text || ""} ${selector} ${snippet}`.toLowerCase().split(/[^\p{L}\p{N}_-]+/u).filter(x => x.length > 3).slice(0, 18);
  return files.map(file => {
    const path = file.path.toLowerCase(), content = file.text.toLowerCase(); let score = 0;
    for (const hint of hints) { const h = hint.replace(/^.*?=/, ""); if (path === h) score += 100; else if (path.endsWith("/" + h) || path.includes(h)) score += 60; else if (h.split("/").pop() && path.includes(h.split("/").pop())) score += 30; }
    if (selector && content.includes(selector.replace(/\s+/g, " ").trim())) score += 25;
    if (snippet.length > 12 && content.replace(/\s+/g, " ").includes(snippet)) score += 80;
    for (const term of terms) { if (path.includes(term)) score += 3; if (content.includes(term)) score += 1; }
    if (issue.id === "html-has-lang" && /\.html?$/i.test(path)) score += 5;
    if (issue.id === "document-title" && /\.html?$/i.test(path)) score += 5;
    return { ...file, score };
  }).sort((a,b) => b.score - a.score).slice(0, 7);
}
function validateProposal(data, candidates) {
  if (!data || !Array.isArray(data.edits) || !data.edits.length) throw new Error("The model returned no source edits. Add data-src/source hints or check that the selected project contains the page source.");
  const byPath = new Map(candidates.map(x => [x.path, x])); const seen = new Set();
  return data.edits.map(edit => {
    const path = safePath(edit.path); const source = byPath.get(path);
    if (seen.has(path)) throw new Error(`The model proposed the same file more than once: ${path}. No changes were written.`);
    seen.add(path);
    if (!source) throw new Error(`Model proposed a file outside the inspected project candidates: ${path}`);
    if (!Array.isArray(edit.changes) || !edit.changes.length) throw new Error(`Proposal for ${path} contains no exact-match edits.`);
    let after = source.text; const changes = [];
    for (const change of edit.changes) {
      if (typeof change.find !== "string" || !change.find || typeof change.replace !== "string" || change.find === change.replace) throw new Error(`Proposal for ${path} contains an invalid patch.`);
      const first = after.indexOf(change.find);
      if (first < 0 || after.indexOf(change.find, first + change.find.length) >= 0) throw new Error(`The proposed source context in ${path} is not a unique exact match. No changes were written.`);
      after = after.slice(0, first) + change.replace + after.slice(first + change.find.length);
      changes.push({ find: change.find, replace: change.replace });
    }
    const findings = Array.isArray(edit.findings) ? edit.findings.map(String) : [];
    if (!findings.length || findings.some(id => !FIXABLE.has(id)) || findings.some(id => !latest.some(item => item.id === id && item.supported))) throw new Error(`Proposal for ${path} cites an unsupported or unscanned finding. No changes were written.`);
    return { path, before: source.text, after, changes, rationale: String(edit.rationale || "Accessibility fix").slice(0, 500), findings };
  });
}
async function propose() {
  const key = $("api-key").value.trim(), model = $("model").value;
  if (!directory || !key || !model) return;
  $("generate").disabled = true; status("api-status", "Reading selected project sources locally, then requesting fix proposals…");
  try {
    const files = await getSourceFiles(); if (!files.length) throw new Error("No supported text source files were found in the selected folder.");
    const supported = latest.filter(x => x.supported);
    const candidates = [...new Map(supported.flatMap(issue => rankFiles(issue, files)).map(f => [f.path, f])).values()].sort((a,b) => b.score - a.score).slice(0, 12);
    const charBudget = 105000; let used = 0; const selected = [];
    for (const f of candidates) { if (f.text.length > 75000 || used + f.text.length > charBudget) continue; selected.push({ path:f.path, text:f.text }); used += f.text.length; }
    if (!selected.length) throw new Error("No complete source file under 75,000 characters fit the request budget. Narrow the project folder or split oversized source files before requesting a fix.");
    const payload = {
      model, max_tokens: 8192, system: "You are a conservative accessibility code-fix assistant. You receive axe-core findings and source files from a user's selected local project. Return ONLY a JSON object: {\"edits\":[{\"path\":string,\"changes\":[{\"find\":string,\"replace\":string}],\"rationale\":string,\"findings\":[string]}]}. Each find must be an exact, unique snippet from that complete supplied file with enough context to occur exactly once; replace it with the minimal corrected snippet. Do not output entire files. Edit only supplied candidate files. Fix only these axe IDs: image-alt, button-name, label, select-name, link-name, html-has-lang, document-title. Do not alter behavior or unrelated code. Prefer explicit labels, meaningful image descriptions from supplied evidence, and actual semantic text. If the context is insufficient to safely fix a finding, omit it. Never claim compliance. Ensure valid JSON, no markdown fences.",
      messages: [{ role:"user", content: JSON.stringify({ findings: supported.map(({ id,title,detail,impact,target,html,text,sourceHints }) => ({id,title,detail,impact,target,html,text,sourceHints})), candidates:selected }) }]
    };
    const res = await fetch("https://api.anthropic.com/v1/messages", { method:"POST", headers:{ "content-type":"application/json", "x-api-key":key, "anthropic-version":"2023-06-01", "anthropic-dangerous-direct-browser-access":"true" }, body:JSON.stringify(payload) });
    const answer = await res.json(); if (!res.ok) throw new Error(answer?.error?.message || `Anthropic returned HTTP ${res.status}`);
    const content = (answer.content || []).filter(x => x.type === "text").map(x => x.text).join("\n").trim();
    const json = content.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
    proposed = validateProposal(JSON.parse(json), selected); recordedEdits = proposed; reviewState = "awaiting review";
    renderReview(); status("api-status", "Proposal received. Nothing has been written; inspect the edits and explicitly apply them.");
  } catch (e) { status("api-status", e.message || String(e), true); }
  finally { refreshButtons(); }
}
function renderReview() {
  const panel = $("review-panel"); panel.classList.remove("hidden"); $("diffs").replaceChildren();
  $("review-summary").textContent = `${proposed.length} file(s) proposed. This is a review preview; no project files have been changed.`;
  for (const edit of proposed) {
    const box = document.createElement("div"); box.className = "diff-file";
    const h = document.createElement("h3"); h.textContent = edit.path; box.append(h);
    const why = document.createElement("p"); why.className = "muted tiny"; why.textContent = edit.rationale; box.append(why);
    for (const change of edit.changes) {
      const before = document.createElement("pre"); before.className = "before"; before.textContent = "− Matched source\n" + change.find;
      const after = document.createElement("pre"); after.className = "after"; after.textContent = "+ Replacement\n" + change.replace;
      box.append(before, after);
    }
    $("diffs").append(box);
  }
  $("apply").disabled = !directory || !proposed.length;
}
async function findHandle(path, create = false) {
  let current = directory; const parts = safePath(path).split("/");
  for (const part of parts.slice(0,-1)) current = await current.getDirectoryHandle(part, { create });
  return await current.getFileHandle(parts[parts.length-1], { create });
}
function unifiedDiff(edit) {
  let current = edit.before; const lines = [`--- a/${edit.path}`, `+++ b/${edit.path}`];
  for (const change of edit.changes) {
    const index = current.indexOf(change.find); const oldStart = current.slice(0, index).split("\n").length;
    const oldCount = change.find.split("\n").length, newCount = change.replace.split("\n").length;
    lines.push(`@@ -${oldStart},${oldCount} +${oldStart},${newCount} @@`);
    for (const line of change.find.split("\n")) lines.push("-" + line);
    for (const line of change.replace.split("\n")) lines.push("+" + line);
    current = current.slice(0, index) + change.replace + current.slice(index + change.find.length);
  }
  return lines.join("\n");
}
async function writeLocal(handle, content) { const writer = await handle.createWritable(); try { await writer.write(content); await writer.close(); } catch (e) { try { await writer.abort(); } catch (_) {} throw e; } }
async function applyProposals() {
  if (!directory || !proposed.length) return;
  $("apply").disabled = true;
  try {
    const permission = await directory.queryPermission({mode:"readwrite"}); if (permission !== "granted" && await directory.requestPermission({mode:"readwrite"}) !== "granted") throw new Error("Folder write permission was not granted.");
    for (const edit of proposed) {
      const handle = await findHandle(edit.path); const current = await (await handle.getFile()).text();
      if (current !== edit.before) throw new Error(`${edit.path} changed on disk since proposal generation. Rescan and request a new proposal. No remaining files were written.`);
    }
    const written = [];
    try { for (const edit of proposed) { const handle = await findHandle(edit.path); await writeLocal(handle, edit.after); written.push(edit); } }
    catch (writeError) { for (const edit of written.reverse()) { try { await writeLocal(await findHandle(edit.path), edit.before); } catch (_) {} } throw new Error(`A file write failed; attempted to restore earlier files. ${writeError.message || writeError}`); }
    if (!applied.size) baseline = lastScan;
    for (const edit of proposed) applied.set(edit.path, { before: applied.get(edit.path)?.before ?? edit.before, after: edit.after });
    reviewState = "applied"; proposed = [];
    $("review-panel").classList.add("hidden");
  } catch (e) { status("review-summary", e.message || String(e), true); $("apply").disabled = false; return; }
  await verify();
}
async function undoEdits() {
  $("undo").disabled = true;
  try {
    const files = [];
    for (const [path, text] of applied) {
      const handle = await findHandle(path);
      if (await (await handle.getFile()).text() !== text.after) throw new Error(`${path} changed after the edits were applied, so nothing was undone.`);
      files.push([handle, text.before]);
    }
    for (const [handle, before] of files) await writeLocal(handle, before);
    applied.clear(); baseline = null; reviewState = "undone by user"; showComparison(null);
    await reloadPage(); await scan();
    status("verify-status", `${files.length} file(s) restored to their original content.`);
  } catch (e) { status("verify-status", e.message || String(e), true); $("undo").disabled = false; }
}
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
async function reloadPage() {
  await wait(1000); // time for the dev server to notice the changed files
  await chrome.tabs.reload(tabId, { bypassCache: true });
  await wait(300);
  for (let i = 0; i < 50 && (await chrome.tabs.get(tabId)).status !== "complete"; i++) await wait(200);
  await wait(700); // time for the app to render
}
/** Scans after a reload. A slow app can look broken at first, so it gets a few more tries. */
async function scanAfterEdits() {
  let result;
  for (let attempt = 0; attempt < 3; attempt++) {
    result = await send("scan");
    if (!compareScans(baseline, result).broken) break;
    await wait(1000);
  }
  if (result.url !== baseline.url) throw new Error("The page address changed. Go back to the scanned page and verify again.");
  return result;
}
function showComparison(value) {
  comparison = value;
  $("undo").disabled = !applied.size; $("undo").classList.toggle("hidden", !applied.size);
  const list = $("verify-results"); list.replaceChildren();
  if (!value) { status("verify-status", ""); return; }
  const fixed = value.results.filter(result => result.passed).length;
  const problems = [value.broken, value.introduced.length ? `New problems: ${value.introduced.join(", ")}.` : ""].filter(Boolean).join(" ");
  status("verify-status", `${fixed} of ${value.results.length} findings fixed and verified. ${problems}${problems ? " Consider undoing the edits." : ""}`, !!problems);
  for (const { finding, passed } of value.results) {
    const li = document.createElement("li"); li.className = passed ? "verified" : "remaining";
    li.textContent = `${passed ? "✅ Fixed" : "❌ Still there"} · ${finding.id} · ${finding.target.join(" → ")}`;
    list.append(li);
  }
}
function verificationReport() {
  if (!comparison) return "";
  const fixed = comparison.results.filter(result => result.passed).length;
  const rows = comparison.results.map(({ finding, passed }) => `| ${finding.id} | ${finding.target.join(", ").replace(/\|/g, "\\|")} | ${passed ? "Fixed" : "Still there"} |`);
  return ["", "## Verification", "", `${fixed} of ${comparison.results.length} supported findings fixed. ${comparison.broken}`, "",
    `New problems: ${comparison.introduced.join(", ") || "none"}`, "", "| Rule | Target | Result |", "|---|---|---|", ...rows, "", "## Current findings", ""].join("\n");
}
function makeReport(findings, url, title, model) {
  const date = new Date().toISOString();
  const rows = findings.map(f => `| ${f.id} | ${f.impact} | ${f.supported ? "Source-fix rule" : "Report only"} | ${String(f.title).replace(/\|/g,"\\|")} | ${String(f.detail || "").replace(/\s+/g," ").replace(/\|/g,"\\|")} | ${(f.target||[]).join(", ").replace(/\|/g,"\\|")} |`).join("\n");
  return `# AccessFix local accessibility report\n\n- Scanned: ${date}\n- Page: ${url}\n- Page title: ${title || "(empty)"}\n- Tool: axe-core 4.14.1 (WCAG 2 A/AA, WCAG 2.1 A/AA, WCAG 2.2 AA and best-practice tags)\n- AI model: ${model || "not used"}\n- Findings: ${findings.length}\n- Source proposal disposition: ${reviewState}\n${verificationReport()}\n| Rule | Impact | Handling | Finding | Summary | Target |\n|---|---|---|---|---|---|\n${rows || "| — | — | — | No axe violations found | — | — |"}\n\n## Scope and limitations\n\nVerification screenshot: verification.png when Chrome permits capture (capture can be unavailable on protected pages).\n\nThis report is a point-in-time axe-core scan, not a complete manual accessibility audit or a WCAG conformance certification. Axe incomplete checks require human review. Lighthouse is not run by this extension. Only image-alt, button-name, label, select-name, link-name, html-has-lang and document-title findings are eligible for AI source proposals; all other rules (including color contrast) remain report-only. Confirm source edits manually and validate in context.\n`;
}
async function saveArtifacts(findings, url, title, screenshot) {
  const report = makeReport(findings, url, title, $("model").value);
  const diff = recordedEdits.length ? `# AccessFix diff\n\nDisposition: ${reviewState}.\n\n${recordedEdits.map(unifiedDiff).join("\n\n")}` : "# AccessFix diff\n\nNo source edits were proposed.\n";
  const folder = await directory.getDirectoryHandle(".accessfix", { create:true });
  await writeLocal(await folder.getFileHandle("report.md", {create:true}), report);
  await writeLocal(await folder.getFileHandle("fixes.diff", {create:true}), diff);
  if (screenshot) { const blob = await (await fetch(screenshot)).blob(); await writeLocal(await folder.getFileHandle("verification.png", {create:true}), blob); }
  status("page-label", `Verification complete. Wrote .accessfix/report.md, fixes.diff${screenshot ? " and verification.png" : ""} inside ${directory.name}.`);
}
async function verify() {
  $("verify").disabled = true;
  try {
    let result;
    if (applied.size) {
      status("verify-status", "Reloading the page and scanning it again…");
      await reloadPage(); result = await scanAfterEdits();
      showComparison(compareScans(baseline, result));
    } else { await getTab(); result = await send("scan"); }
    lastScan = result; showFindings(result.findings || []);
    let screenshot = null; try { screenshot = await chrome.tabs.captureVisibleTab(null, { format:"png" }); } catch (_) {}
    await saveArtifacts(result.findings || [], result.url, result.title, screenshot);
  } catch(e) { status("verify-status", `Verification failed: ${e.message || e}`, true); $("undo").classList.toggle("hidden", !applied.size); $("undo").disabled = !applied.size; }
  finally { refreshButtons(); }
}
$("choose-folder").addEventListener("click", chooseFolder);
$("scan").addEventListener("click", scan);
$("load-models").addEventListener("click", loadAnthropicModels);
$("api-key").addEventListener("input", () => { $("model").replaceChildren(new Option("Load models after key entry", "")); $("model").disabled = true; refreshButtons(); });
$("model").addEventListener("change", refreshButtons);
$("generate").addEventListener("click", propose);
$("apply").addEventListener("click", applyProposals);
$("discard").addEventListener("click", () => { if (proposed.length) reviewState = "discarded by user"; proposed = []; $("review-panel").classList.add("hidden"); refreshButtons(); });
$("verify").addEventListener("click", verify);
$("undo").addEventListener("click", undoEdits);
restoreHandle();
scan();
