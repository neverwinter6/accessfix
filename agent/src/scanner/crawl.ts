// Follows the links of a site, to check all its pages in one run.
import { chromium } from "playwright";

export async function findPages(start: string, limit = 10): Promise<string[]> {
  const { origin } = new URL(start);
  const queue = [new URL(start).href];
  const visited = new Set<string>();
  const contents = new Set<string>();
  const pages: string[] = [];

  const browser = await chromium.launch();
  try {
    const page = await (await browser.newContext()).newPage();
    while (queue.length && pages.length < limit) {
      const url = queue.shift()!;
      if (visited.has(url)) continue;
      visited.add(url);

      const response = await page.goto(url, { waitUntil: "networkidle" });
      if (!response?.ok() || !response.headers()["content-type"]?.includes("text/html")) continue;

      // Single page apps serve the same page under many addresses: check it once.
      const content = await page.evaluate(() => document.documentElement.outerHTML);
      if (contents.has(content)) continue;
      contents.add(content);
      pages.push(url);

      const links = await page.locator("a[href]").evaluateAll((anchors) => anchors.map((a) => (a as HTMLAnchorElement).href));
      for (const link of links) {
        const next = new URL(link);
        next.hash = "";
        if (next.origin === origin && /(\/[^/.]*|\.html?)$/.test(next.pathname)) queue.push(next.href);
      }
    }
  } finally {
    await browser.close();
  }
  if (!pages.length) throw new Error(`No page could be opened at ${start}`);
  return pages;
}
