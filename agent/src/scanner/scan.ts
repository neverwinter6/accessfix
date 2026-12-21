// Playwright + axe-core → Violation[]
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { AxeBuilder } from "@axe-core/playwright";
import { chromium } from "playwright";
import type { Impact, Rule, Violation } from "../types.js";
import { announce, announcementKey } from "./announce.js";

export const RULES: Rule[] = [
  "image-alt",
  "button-name",
  "label",
  "select-name",
  "link-name",
  "html-has-lang",
  "document-title",
];

export type Scan = {
  violations: Violation[];
  contrastIssues: string[]; // selectors: reported, never fixed
  screenshot: Buffer; // full page
  issueCounts: Record<string, number>; // every axe rule, to spot errors introduced by a fix
  pageText: string; // visible text, so the model knows what the page is about
  elementCount: number; // used to detect a page broken by a fix
  heard: Record<string, string>; // what a screen reader gets, by rule and selector
};

export type ScanOptions = {
  shotsDir?: string; // where to save the screenshots of images
  listen?: { rule: string; selector: string }[]; // elements to describe besides the violations
};

export async function scan(url: string, { shotsDir, listen = [] }: ScanOptions = {}): Promise<Scan> {
  const browser = await chromium.launch();
  try {
    // axe needs a page that belongs to an explicit context.
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    const response = await page.goto(url, { waitUntil: "networkidle" });
    if (!response?.ok()) throw new Error(`${url} answered ${response?.status() ?? "nothing"}`);
    if (await page.locator("vite-error-overlay").count()) throw new Error("The site does not compile");

    const results = await new AxeBuilder({ page }).analyze();
    const violations: Violation[] = [];
    const contrastIssues: string[] = [];

    const wanted = results.violations.filter((r) => r.id === "color-contrast" || RULES.includes(r.id as Rule));
    for (const result of wanted) {
      for (const node of result.nodes) {
        const selector = node.target.join(" ");
        if (result.id === "color-contrast") {
          contrastIssues.push(selector);
          continue;
        }
        const violation: Violation = {
          id: `v-${String(violations.length + 1).padStart(3, "0")}`,
          rule: result.id as Rule,
          impact: (result.impact ?? "serious") as Impact,
          page: url,
          selector,
          // axe shortens long HTML, so read the element itself.
          html: (await page.locator(selector).first().evaluate((element) => element.outerHTML)).slice(0, 2000),
        };
        violations.push(violation);
      }
    }

    const heard: Record<string, string> = {};
    for (const { rule, selector } of [...violations, ...listen]) {
      heard[announcementKey(rule, selector)] = await announce(page, rule, selector);
    }

    // Screenshots come last: taking one adds style="" to inputs, which would change the HTML read above.
    if (shotsDir) {
      await mkdir(shotsDir, { recursive: true });
      for (const violation of violations.filter((v) => v.rule === "image-alt")) {
        const path = join(shotsDir, `${violation.id}.png`);
        // An invisible image cannot be captured: the model then works from the code alone.
        await page
          .locator(violation.selector)
          .first()
          .screenshot({ path, timeout: 5000 })
          .then(() => (violation.screenshot = path))
          .catch(() => {});
      }
    }

    return {
      violations,
      heard,
      contrastIssues,
      screenshot: await page.screenshot({ fullPage: true }),
      // Best practice advice is not a WCAG failure, and a good fix can trigger it (e.g. "region").
      issueCounts: Object.fromEntries(
        results.violations.filter((r) => !r.tags.includes("best-practice")).map((r) => [r.id, r.nodes.length]),
      ),
      pageText: (await page.locator("body").innerText()).slice(0, 1500),
      elementCount: await page.locator("body *").count(),
    };
  } finally {
    await browser.close();
  }
}
