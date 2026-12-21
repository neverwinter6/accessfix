// Lighthouse accessibility score (0-100).
import { createServer } from "node:net";
import lighthouse from "lighthouse";
import { chromium } from "playwright";

async function freePort(): Promise<number> {
  return new Promise((resolve) => {
    const server = createServer().listen(0, () => {
      const { port } = server.address() as { port: number };
      server.close(() => resolve(port));
    });
  });
}

export async function lighthouseScore(url: string): Promise<number | undefined> {
  const port = await freePort();
  const browser = await chromium.launch({ args: [`--remote-debugging-port=${port}`] });
  try {
    const result = await lighthouse(url, { port, onlyCategories: ["accessibility"], output: "json", logLevel: "silent" });
    const score = result?.lhr.categories.accessibility?.score;
    return score == null ? undefined : Math.round(score * 100);
  } finally {
    await browser.close();
  }
}
