// The page behind "npm run ui". Text from the site is only ever added with textContent.
const $ = (id) => document.getElementById(id);
const findForm = $("find-form");
const fixForm = $("fix-form");
const accountDialog = $("account-dialog");
const accountForm = $("account-form");
const themeToggle = $("theme-toggle");
const apiKeyInput = $("api-key");
const STEPS = ["scan", "locate", "fix", "verify", "report"];
const RULE_NAMES = {
  "image-alt": "Image without a description",
  "button-name": "Button without a name",
  label: "Field without a label",
  "select-name": "Menu without a name",
  "link-name": "Link without a name",
  "html-has-lang": "Page language missing",
  "document-title": "Page title missing",
};
const THEME_KEY = "accessfix-theme";

let target; // the site that was searched: fixing always uses the same one
let stopped = false;
let settings = { provider: "ollama", hasKey: false, localReady: false };
let statusVersion = 0;
let statusLoaded = false;

const count = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const post = (path, body = {}) =>
  fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

function say(element, text, isError = false) {
  element.textContent = text;
  element.classList.toggle("error", isError);
}

/** Enables or disables the forms while an action is running. */
function setBusy(busy) {
  for (const control of document.querySelectorAll("form input, form button, #provider-ollama, #provider-anthropic")) {
    control.disabled = busy;
  }
  if (!busy) showCost();
}

function showFound({ pages, violations, contrast, edits, unlocated }) {
  $("found-title").textContent = violations ? `${count(violations, "problem")} on ${count(pages, "page")}` : "No problems AccessFix can fix";
  const notes = [];
  if (violations) notes.push(`${count(edits.length, "edit")} in the code can fix ${unlocated ? "most of them" : "all of them"}.`);
  if (unlocated) notes.push(`${count(unlocated, "problem")} not found in the code yet: the model will look for the file.`);
  if (contrast) notes.push(`${count(contrast, "color contrast problem")} for a person to check: AccessFix does not change colors.`);
  $("found-note").textContent = notes.join(" ");
  $("edits").replaceChildren(
    ...edits.map(({ rule, file, line, places }) => {
      const item = document.createElement("li");
      const name = document.createElement("span");
      name.textContent = RULE_NAMES[rule] + (places > 1 ? ` (${places} places)` : "");
      const where = document.createElement("code");
      where.textContent = `${file.replaceAll("\\", "/")}:${line}`;
      item.append(name, where);
      return item;
    }),
  );
  const total = edits.length + unlocated;
  fixForm.hidden = total === 0;
  fixForm.max.max = total;
  fixForm.max.value = total;
  showCost();
  $("found").hidden = false;
  $("found-title").focus();
}

function showCost() {
  const edits = Number(fixForm.max.value) || 0;
  const api = settings.provider === "anthropic";
  const ready = api ? settings.hasKey : settings.localReady;
  $("fix").textContent = "Fix with AI";
  $("fix").disabled = !ready;
  $("cost").textContent = api
    ? ready
      ? `Uses your Anthropic credits: ${count(edits, "API call")}, plus one for each fix that needs a second try.`
      : "Add your Anthropic API key in settings to fix."
    : ready
      ? `Runs ${count(edits, "local model call")}. Runs on this computer.`
      : "Local model not ready. Open settings for details.";
}

/** Reads the local Ollama status returned by /api/status. */
function setLocalModelState(status) {
  settings.localReady = Boolean(status?.ready);
  const state = $("model-state");
  state.textContent = settings.localReady ? "Local model ready." : status?.available ? "Local model missing." : "Ollama is not reachable.";
  state.classList.toggle("is-error", !settings.localReady);
  const models = status?.models ? Object.entries(status.models).map(([task, model]) => `${task}: ${model}`).join(" · ") : "";
  $("model-detail").textContent = [status?.endpoint ? `Endpoint: ${status.endpoint}` : "", models ? `Models: ${models}` : ""].filter(Boolean).join("\n");
  const missing = Array.isArray(status?.missing) ? status.missing : [];
  const fineTunedMissing = missing.includes("accessfix-qwen3.5-9b");
  const pullable = missing.filter((model) => model !== "accessfix-qwen3.5-9b");
  const install = [
    fineTunedMissing ? "Build the fine-tuned model with training/create_ollama_model.ps1 (see training/README.md)." : "",
    pullable.length ? `Install with: ${pullable.map((model) => `ollama pull ${model}`).join("; ")}` : "",
  ].filter(Boolean).join("\n");
  $("model-error").textContent = [status?.error ?? "", install].filter(Boolean).join("\n");
}

function renderProviderState() {
  $("provider-ollama").checked = settings.provider === "ollama";
  $("provider-anthropic").checked = settings.provider === "anthropic";
  $("local-panel").hidden = settings.provider !== "ollama";
  $("api-panel").hidden = settings.provider !== "anthropic";
  $("key-state").textContent = settings.hasKey ? "Key saved on this computer." : "No API key saved yet.";
  $("key-state").classList.toggle("is-saved", settings.hasKey);
  $("clear-key").hidden = !settings.hasKey;
  showCost();
}

function setStatus(body) {
  settings.provider = body.provider === "anthropic" ? "anthropic" : "ollama";
  settings.hasKey = Boolean(body.hasKey);
  setLocalModelState(body.local);
  renderProviderState();
  statusLoaded = true;
}

async function refreshStatus() {
  const version = ++statusVersion;
  try {
    const response = await fetch("/api/status");
    if (!response.ok) throw new Error("Status request failed");
    const body = await response.json();
    if (version !== statusVersion) return;
    setStatus(body);
  } catch {
    if (version !== statusVersion) return;
    statusLoaded = false;
    if (!settings.hasKey) $("key-state").textContent = "API key status unavailable.";
    setLocalModelState({ available: false, ready: false, error: "Could not read the local model status." });
    showCost();
  }
}

async function saveSettings(body, messageElement) {
  statusVersion += 1;
  try {
    const response = await post("/api/settings", body);
    const result = await response.json();
    if (!response.ok) throw new Error(result.error);
    settings.provider = result.provider === "anthropic" ? "anthropic" : "ollama";
    settings.hasKey = Boolean(result.hasKey);
    renderProviderState();
    statusLoaded = true;
    say($("settings-message"), "");
    say($("account-message"), "");
    return true;
  } catch (error) {
    $("provider-ollama").checked = settings.provider === "ollama";
    $("provider-anthropic").checked = settings.provider === "anthropic";
    say(messageElement, error.message, true);
    return false;
  }
}

for (const radio of document.querySelectorAll('input[name="provider"]')) {
  radio.addEventListener("change", async () => {
    if (!radio.checked) return;
    setBusy(true);
    try {
      await saveSettings({ provider: radio.value === "anthropic" ? "anthropic" : "ollama" }, $("settings-message"));
    } finally {
      setBusy(false);
    }
  });
}

accountForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const apiKey = apiKeyInput.value.trim();
  if (!apiKey) {
    say($("account-message"), "Write your Anthropic API key first.", true);
    apiKeyInput.focus();
    return;
  }
  setBusy(true);
  try {
    const ok = await saveSettings({ provider: "anthropic", apiKey }, $("account-message"));
    if (ok) {
      apiKeyInput.value = "";
      say($("account-message"), "Saved. You can now fix problems with the API.");
    }
  } finally {
    setBusy(false);
  }
});

$("clear-key").addEventListener("click", async () => {
  setBusy(true);
  try {
    const ok = await saveSettings({ provider: "anthropic", apiKey: "" }, $("account-message"));
    if (ok) say($("account-message"), "Key removed.");
  } finally {
    setBusy(false);
  }
});

function currentTheme() {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

function updateReportTheme() {
  const theme = currentTheme();
  const link = $("open-report");
  if (link) link.href = `/report?theme=${theme}`;
  const result = $("result");
  const report = $("report");
  if (report && result && !result.hidden) report.src = `/report?theme=${theme}&${Date.now()}`;
}

function applyTheme(theme, persist = false) {
  const dark = theme === "dark";
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  document.documentElement.style.colorScheme = dark ? "dark" : "light";
  if (themeToggle) themeToggle.setAttribute("aria-checked", String(dark));
  if (persist) {
    try {
      localStorage.setItem(THEME_KEY, dark ? "dark" : "light");
    } catch {
      // Storage can be disabled; the theme still applies for this page.
    }
  }
  updateReportTheme();
}

themeToggle?.addEventListener("click", () => applyTheme(currentTheme() === "dark" ? "light" : "dark", true));

// The agent's log lines tell which step it is on.
function stepOf(line) {
  if (line.startsWith("Scanning")) return "scan";
  if (line.startsWith("Locating")) return "locate";
  if (/^(Fixing|Retrying) /.test(line)) return "fix";
  if (line.startsWith("Verifying")) return "verify";
  if (line.startsWith("# AccessFix report")) return "report";
}

function showStep(step, finished = false) {
  const current = STEPS.indexOf(step);
  for (const item of $("steps").children) {
    const index = STEPS.indexOf(item.dataset.step);
    item.classList.toggle("done", index < current || (finished && index === current));
    if (index === current && !finished) item.setAttribute("aria-current", "step");
    else item.removeAttribute("aria-current");
  }
}

/** Reads one JSON object per line from a streamed response. */
async function* messages(response) {
  let rest = "";
  for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
    const lines = (rest + chunk).split("\n");
    rest = lines.pop();
    for (const line of lines) yield JSON.parse(line);
  }
}

findForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  target = { url: findForm.url.value, repo: findForm.repo.value, crawl: findForm.crawl.checked };
  for (const id of ["found", "progress", "result"]) $(id).hidden = true;
  setBusy(true);
  say($("message"), "Opening the site and looking for problems…");
  try {
    const response = await post("/api/find", target);
    const body = await response.json();
    if (!response.ok) throw new Error(body.error);
    say($("message"), "");
    setBusy(false);
    showFound(body);
  } catch (error) {
    say($("message"), error.message, true);
    setBusy(false);
  }
});

fixForm.addEventListener("input", showCost);

fixForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const edits = Number(fixForm.max.value);
  const keep = fixForm.keep.checked;
  stopped = false;
  setBusy(true);
  $("result").hidden = true;
  $("log").textContent = "";
  $("progress").hidden = false;
  $("progress-title").textContent = "Working";
  $("stop").hidden = false;
  showStep("scan");
  say($("now"), "Starting…");
  $("progress-title").focus();

  let ok = false;
  let started = 0;
  let cost = "";
  let lastLine = "";
  let inReport = false;
  try {
    const response = await post("/api/fix", { ...target, max: edits, keep });
    if (!response.ok) throw new Error((await response.json()).error);
    for await (const { line = "", done, ok: succeeded } of messages(response)) {
      if (done) ok = succeeded;
      if (!line) continue;
      const step = stepOf(line);
      if (step) showStep(step);
      if (step === "report") inReport = true;
      if (line.startsWith("Model calls:")) cost = line;
      if (inReport || stopped) continue; // the page shows the full report instead
      $("log").textContent += `${line}\n`;
      lastLine = line;
      if (line.startsWith("Fixing ")) started += 1;
      say($("now"), line.startsWith("Fixing ") ? `${line} (${started} of ${edits})` : line);
    }
    if (!ok) throw new Error(lastLine || "AccessFix stopped.");
    showStep("report", true);
    $("progress-title").textContent = "Done";
    say($("now"), `${cost}. ${keep ? "The fixes are in your files." : "Your files are back to how they were."}`);
    $("result").hidden = false;
    updateReportTheme();
  } catch (error) {
    $("progress-title").textContent = stopped ? "Stopped" : "Something went wrong";
    const files = keep ? "Check your files: some fixes may already be in them." : "Your files are back to how they were.";
    say($("now"), stopped ? files : `${error.message} ${files}`, !stopped);
    for (const item of $("steps").children) item.removeAttribute("aria-current");
  } finally {
    $("stop").hidden = true;
    setBusy(false);
    $("progress-title").focus();
  }
});

// The agent restores the files before it ends, and only then the page says so.
$("stop").addEventListener("click", () => {
  stopped = true;
  say($("now"), "Stopping…");
  post("/api/stop");
});

$("account-button").addEventListener("click", () => {
  if (!accountDialog.open) accountDialog.showModal();
  if (!statusLoaded) refreshStatus();
});

$("close-account").addEventListener("click", () => accountDialog.close());

accountDialog.addEventListener("click", (event) => {
  if (event.target === accountDialog) accountDialog.close();
});

applyTheme(currentTheme());
refreshStatus();
