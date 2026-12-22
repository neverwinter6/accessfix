import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { PNG } from "pngjs";
import { describe, expect, it } from "vitest";
import { addDataSrc } from "../../plugin/vite-plugin-data-src/src/index.js";
import { worse } from "../src/check.js";
import { coveredByImageFix } from "../src/fixer/covered.js";
import { applyEdit } from "../src/fixer/fix.js";
import { anthropicModelFor, modelFor, ollamaEndpoint, parseModelJson, provider } from "../src/fixer/model.js";
import { locate, resolveInRepo } from "../src/locator/locate.js";
import { withApiKey, withProvider } from "../src/ui/account.js";
import { cliArgs, isLocalRequest, readTarget } from "../src/ui/request.js";
import { buildHtmlReport } from "../src/reporter/html.js";
import { buildReport } from "../src/reporter/report.js";
import type { Scan } from "../src/scanner/scan.js";
import type { Violation } from "../src/types.js";
import { newIssues, verify } from "../src/verifier/verify.js";

const violation = (over: Partial<Violation> = {}): Violation => ({
  id: "v-001",
  rule: "image-alt",
  impact: "critical",
  page: "http://localhost",
  selector: "img",
  html: '<img src="/a.png">',
  ...over,
});

const noModel = async (): Promise<never> => {
  throw new Error("the model must not be called");
};

describe("data-src plugin", () => {
  it("marks DOM elements with file and line, not components", () => {
    const { code } = addDataSrc("const a = (\n  <div>\n    <Card />\n  </div>\n);", "src/A.tsx");
    expect(code).toContain('<div data-src="src/A.tsx:2">');
    expect(code).toContain("<Card />");
  });
});

describe("locator", () => {
  it("reads data-src from the element", async () => {
    const found = await locate(violation({ html: '<img data-src="src/App.tsx:14" src="/a.png">' }), ".", noModel);
    expect(found).toEqual({ file: "src/App.tsx", line: 14 });
  });

  const site = fileURLToPath(new URL("fixtures/static-site", import.meta.url));
  const onPage = (path: string, over: Partial<Violation>) => violation({ page: `http://localhost/${path}`, ...over });

  it("tells identical elements apart in static HTML", async () => {
    const second = onPage("index.html", {
      rule: "button-name",
      selector: "li:nth-child(2) > button",
      html: '<button class="reserve"><span aria-hidden="true">+</span></button>',
    });
    expect(await locate(second, site, noModel)).toEqual({ file: "index.html", line: 21 });
  });

  it("uses the HTML file of the scanned page", async () => {
    const title = onPage("contact.html", { rule: "document-title", selector: "html", html: "<html>" });
    expect(await locate(title, site, noModel)).toEqual({ file: "contact.html", line: 3 });
  });

  it("refuses paths outside the repository", () => {
    expect(() => resolveInRepo("/repo", "../etc/passwd")).toThrow();
  });
});

describe("applyEdit", () => {
  const edit = { oldText: "<img />", newText: '<img alt="x" />', explanation: "" };

  it("changes the occurrence closest to the violation", () => {
    expect(applyEdit("<img />\n\n\n<img />", edit, 4)).toBe('<img />\n\n\n<img alt="x" />');
  });

  it("fails when the text is not in the file", () => {
    expect(() => applyEdit("<p />", edit, 1)).toThrow(/not found/);
  });
});

describe("verify", () => {
  const png = PNG.sync.write(new PNG({ width: 2, height: 2 }));
  const scanOf = (violations: Violation[], elementCount = 20): Scan => ({
    violations,
    contrastIssues: [],
    screenshot: png,
    pageText: "",
    heard: {},
    issueCounts: {},
    elementCount,
  });
  const before = scanOf([violation()]);

  it("passes when the violation is gone", () => {
    expect(verify(before, scanOf([]), [violation()])[0].passed).toBe(true);
  });

  it("fails when the violation is still there", () => {
    expect(verify(before, scanOf([violation()]), [violation()])[0].passed).toBe(false);
  });

  it("passes a fixed element even if an identical one is still broken", () => {
    const first = violation({ selector: "li:nth-child(1) > button" });
    const second = violation({ id: "v-002", selector: "li:nth-child(2) > button" });
    expect(verify(scanOf([first, second]), scanOf([second]), [first])[0].passed).toBe(true);
  });

  it("reports problems introduced by a fix", () => {
    const after = { ...scanOf([]), issueCounts: { "aria-valid-attr": 1, region: 2 } };
    expect(newIssues({ ...scanOf([]), issueCounts: { region: 2 } }, after)).toEqual(["aria-valid-attr"]);
  });

  it("fails when the page broke, even with no violations left", () => {
    expect(verify(before, new Error("does not compile"), [violation()])[0].passed).toBe(false);
    expect(verify(before, scanOf([], 1), [violation()])[0].passed).toBe(false);
  });
});

describe("coveredByImageFix", () => {
  const image = violation({ id: "img", source: { file: "src/A.tsx", line: 3 }, html: '<img data-src="src/A.tsx:3" src="/logo.svg">' });
  const link = (html: string) => violation({ id: "link", rule: "link-name", html });

  it("links a nameless link to the image inside it", () => {
    const covered = coveredByImageFix([image, link(`<a href="/">${image.html}</a>`)]);
    expect(covered.get("link")).toBe("img");
  });

  it("leaves a link with an icon alone", () => {
    expect(coveredByImageFix([image, link('<a href="/"><svg></svg></a>')]).size).toBe(0);
  });
});

describe("report", () => {
  it("lists the problems that are not fixed", () => {
    const summary = { url: "http://localhost", violations: [], fixes: [], verifications: [] };
    const report = buildReport(summary, { contrastIssues: [], otherIssues: { region: 2 } });
    expect(report).toContain("`region`: 2");
    expect(report).not.toContain("Lighthouse");
  });
});

describe("screen reader view", () => {
  const summary = {
    url: "http://localhost",
    violations: [violation({ rule: "button-name" })],
    fixes: [],
    verifications: [{ violationId: "v-001", passed: true, layoutChanged: false }],
  };
  const extras = { contrastIssues: [], heard: new Map([["v-001", { before: "button", after: 'button "<b>"' }]]) };

  it("shows before and after in the report", () => {
    expect(buildReport(summary, extras)).toContain('| button | button "<b>" |');
  });

  it("never puts text from the site into the HTML report unescaped", () => {
    const html = buildHtmlReport(summary, extras, [], "<script>alert(1)</script>");
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<b>");
  });
});

describe("check", () => {
  it("fails only for problems that are new compared to the baseline", () => {
    expect(worse({ label: 2, "link-name": 1 }, { label: 2 })).toEqual(["link-name"]);
    expect(worse({ label: 1 }, { label: 2 })).toEqual([]);
  });
});

describe("local model", () => {
  it("uses the fine-tuned model by default and accepts a per-task override", () => {
    const old = { model: process.env.ACCESSFIX_MODEL, fix: process.env.ACCESSFIX_MODEL_FIX };
    delete process.env.ACCESSFIX_MODEL;
    delete process.env.ACCESSFIX_MODEL_FIX;
    expect(modelFor("fix")).toBe("accessfix-qwen3.5-9b");
    process.env.ACCESSFIX_MODEL_FIX = "my-fix-model";
    expect(modelFor("fix")).toBe("my-fix-model");
    expect(modelFor("locate")).toBe("accessfix-qwen3.5-9b");
    if (old.model === undefined) delete process.env.ACCESSFIX_MODEL;
    else process.env.ACCESSFIX_MODEL = old.model;
    if (old.fix === undefined) delete process.env.ACCESSFIX_MODEL_FIX;
    else process.env.ACCESSFIX_MODEL_FIX = old.fix;
  });

  it("accepts an Ollama host with or without a scheme", () => {
    const old = process.env.OLLAMA_HOST;
    process.env.OLLAMA_HOST = "127.0.0.1:11434";
    expect(ollamaEndpoint()).toBe("http://127.0.0.1:11434");
    process.env.OLLAMA_HOST = "http://models.local:11434/";
    expect(ollamaEndpoint()).toBe("http://models.local:11434");
    if (old === undefined) delete process.env.OLLAMA_HOST;
    else process.env.OLLAMA_HOST = old;
  });

  it("reads JSON even when it is wrapped in a code fence", () => {
    expect(parseModelJson('```json\n{"oldText":"a","newText":"b"}\n```')).toEqual({ oldText: "a", newText: "b" });
  });
});

describe("model provider", () => {
  it("uses a saved key by default and lets ACCESSFIX_PROVIDER override it", () => {
    const old = { provider: process.env.ACCESSFIX_PROVIDER, key: process.env.ANTHROPIC_API_KEY };
    delete process.env.ACCESSFIX_PROVIDER;
    process.env.ANTHROPIC_API_KEY = "test-key";
    expect(provider()).toBe("anthropic");
    process.env.ACCESSFIX_PROVIDER = "ollama";
    expect(provider()).toBe("ollama");
    process.env.ACCESSFIX_PROVIDER = "anthropic";
    delete process.env.ANTHROPIC_API_KEY;
    expect(provider()).toBe("anthropic");
    if (old.provider === undefined) delete process.env.ACCESSFIX_PROVIDER;
    else process.env.ACCESSFIX_PROVIDER = old.provider;
    if (old.key === undefined) delete process.env.ANTHROPIC_API_KEY;
    else process.env.ANTHROPIC_API_KEY = old.key;
  });

  it("defaults to open models without a key", () => {
    const old = { provider: process.env.ACCESSFIX_PROVIDER, key: process.env.ANTHROPIC_API_KEY };
    delete process.env.ACCESSFIX_PROVIDER;
    delete process.env.ANTHROPIC_API_KEY;
    expect(provider()).toBe("ollama");
    if (old.provider === undefined) delete process.env.ACCESSFIX_PROVIDER;
    else process.env.ACCESSFIX_PROVIDER = old.provider;
    if (old.key === undefined) delete process.env.ANTHROPIC_API_KEY;
    else process.env.ANTHROPIC_API_KEY = old.key;
  });

  it("uses Claude models for API tasks and accepts a per-task override", () => {
    const old = { model: process.env.ACCESSFIX_ANTHROPIC_MODEL, fix: process.env.ACCESSFIX_ANTHROPIC_MODEL_FIX };
    delete process.env.ACCESSFIX_ANTHROPIC_MODEL;
    delete process.env.ACCESSFIX_ANTHROPIC_MODEL_FIX;
    expect(anthropicModelFor("fix")).toBe("claude-sonnet-5-5");
    expect(anthropicModelFor("locate")).toBe("claude-haiku-5-5");
    process.env.ACCESSFIX_ANTHROPIC_MODEL_FIX = "my-api-model";
    expect(anthropicModelFor("fix")).toBe("my-api-model");
    if (old.model === undefined) delete process.env.ACCESSFIX_ANTHROPIC_MODEL;
    else process.env.ACCESSFIX_ANTHROPIC_MODEL = old.model;
    if (old.fix === undefined) delete process.env.ACCESSFIX_ANTHROPIC_MODEL_FIX;
    else process.env.ACCESSFIX_ANTHROPIC_MODEL_FIX = old.fix;
  });
});

describe("model settings", () => {
  it("updates only the Anthropic key in .env", () => {
    const before = "ANTHROPIC_API_KEY=old-key\nOTHER_VALUE=keep-me\n";
    expect(withApiKey(before, "new-key")).toBe('OTHER_VALUE=keep-me\nANTHROPIC_API_KEY="new-key"\n');
    expect(withApiKey(before, "")).toBe("OTHER_VALUE=keep-me\n");
  });

  it("stores the selected provider in .env", () => {
    const before = "ACCESSFIX_PROVIDER=ollama\nOTHER_VALUE=keep-me\n";
    expect(withProvider(before, "anthropic")).toBe('OTHER_VALUE=keep-me\nACCESSFIX_PROVIDER="anthropic"\n');
    expect(withProvider(before, "")).toBe("OTHER_VALUE=keep-me\n");
  });
});

describe("web interface", () => {
  const headers = { host: "localhost:4400", origin: "http://localhost:4400" };

  it("refuses requests sent by other websites", () => {
    expect(isLocalRequest("POST", headers, 4400)).toBe(true);
    expect(isLocalRequest("POST", { ...headers, origin: "https://evil.example" }, 4400)).toBe(false);
    expect(isLocalRequest("POST", { host: headers.host }, 4400)).toBe(false);
    expect(isLocalRequest("GET", { host: "evil.example" }, 4400)).toBe(false);
  });

  it("turns the form into command line options", () => {
    const target = readTarget({ url: "http://localhost:5173", repo: "./site", crawl: true, max: 2 }, "/work");
    expect(cliArgs(target)).toEqual(["--url=http://localhost:5173", `--repo=${resolve("/work", "site")}`, "--max=2", "--crawl"]);
    expect(() => readTarget({ url: "file:///etc/passwd", repo: "." }, "/work")).toThrow("full address");
    expect(() => readTarget({ url: "http://localhost", repo: ".", max: 0 }, "/work")).toThrow("1 or more");
  });
});
