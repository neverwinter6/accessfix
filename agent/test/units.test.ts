import { PNG } from "pngjs";
import { describe, expect, it } from "vitest";
import { addDataSrc } from "../../plugin/vite-plugin-data-src/src/index.js";
import { coveredByImageFix } from "../src/fixer/covered.js";
import { applyEdit } from "../src/fixer/fix.js";
import { locate, resolveInRepo } from "../src/locator/locate.js";
import type { Scan } from "../src/scanner/scan.js";
import type { Violation } from "../src/types.js";
import { verify } from "../src/verifier/verify.js";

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
    elementCount,
  });
  const before = scanOf([violation()]);

  it("passes when the violation is gone", () => {
    expect(verify(before, scanOf([]), [violation()])[0].passed).toBe(true);
  });

  it("fails when the violation is still there", () => {
    expect(verify(before, scanOf([violation()]), [violation()])[0].passed).toBe(false);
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
