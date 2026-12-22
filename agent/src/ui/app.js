// The page behind "npm run ui". Text from the site is only ever added with textContent.
const $ = (id) => document.getElementById(id);
const findForm = $("find-form");
const fixForm = $("fix-form");
const accountForm = $("account-form");
const accountDialog = $("account-dialog");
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

let target; // the site that was searched: fixing always uses the same one
let stopped = false;
let hasKey = false;

const count = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const post = (path, body = {}) =>
  fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

function say(element, text, isError = false) {
  element.textContent = text;
  element.classList.toggle("error", isError);
}

/** Enables or disables the forms while an action is running. */
function setBusy(busy) {
  for (const control of document.querySelectorAll("form input, form button")) control.disabled = busy;
  if (!busy) showCost();
}

/** Shows whether the account has an API key, here and in the header. */
function setKeyState(available) {
  hasKey = available;
  $("no-key").hidden = available;
  $("key-state").textContent = available ? "Key saved on this computer." : "No API key saved yet.";
  $("key-state").classList.toggle("is-saved", available);
  $("clear-key").hidden = !available;
  $("key-badge").textContent = available ? "Key saved" : "No key";
  $("key-badge").classList.toggle("is-saved", available);
  showCost();
}

function showFound({ pages, violations, contrast, edits, unlocated }) {
  $("found-title").textContent = violations ? `${count(violations, "problem")} on ${count(pages, "page")}` : "No problems AccessFix can fix";
  const notes = [];
  if (violations) notes.push(`${count(edits.length, "edit")} in the code can fix ${unlocated ? "most of them" : "all of them"}.`);
  if (unlocated) notes.push(`${count(unlocated, "problem")} not found in the code yet: the AI will look for the file.`);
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
  $("metric-pages").textContent = pages;
  $("metric-problems").textContent = violations;
  $("metric-edits").textContent = edits.length;
  $("metric-calls").textContent = "0";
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
  $("fix").textContent = "Fix with AI";
  $("fix").disabled = !hasKey;
  $("cost").textContent = hasKey
    ? `Uses your credits: ${count(edits, "AI call")}, plus one for each fix that needs a second try`
    : "Add your Anthropic key in Account to fix.";
}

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
  for (const id of ["metric-pages", "metric-problems", "metric-edits"]) $(id).textContent = "—";
  $("metric-calls").textContent = "0";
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
      if (line.startsWith("Model calls:")) {
        cost = line;
        const calls = line.match(/Model calls: (\d+)/);
        if (calls) $("metric-calls").textContent = calls[1];
      }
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
    $("report").src = `/report?${Date.now()}`;
    $("result").hidden = false;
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
  if (!accountDialog.open) {
    accountDialog.showModal();
    $("api-key").focus();
  }
});

$("close-account").addEventListener("click", () => accountDialog.close());

accountDialog.addEventListener("click", (event) => {
  if (event.target === accountDialog) accountDialog.close();
});

accountForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const apiKey = $("api-key").value.trim();
  if (!apiKey) {
    say($("account-message"), "Write your Anthropic API key first.", true);
    $("api-key").focus();
    return;
  }
  setBusy(true);
  try {
    const response = await post("/api/account", { apiKey });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error);
    $("api-key").value = "";
    setKeyState(body.hasKey);
    say($("account-message"), "Saved. You can now fix problems with AI.");
  } catch (error) {
    say($("account-message"), error.message, true);
  } finally {
    setBusy(false);
  }
});

$("clear-key").addEventListener("click", async () => {
  setBusy(true);
  try {
    const response = await post("/api/account", { apiKey: "" });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error);
    setKeyState(body.hasKey);
    say($("account-message"), "Key removed.");
  } catch (error) {
    say($("account-message"), error.message, true);
  } finally {
    setBusy(false);
  }
});

fetch("/api/status")
  .then((response) => response.json())
  .then(({ hasKey: available }) => setKeyState(available));
