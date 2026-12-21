// What a screen reader gets from an element: its role and accessible name.
import type { Page } from "playwright";

export const announcementKey = (rule: string, selector: string) => `${rule} ${selector}`;

export async function announce(page: Page, rule: string, selector: string): Promise<string> {
  if (rule === "html-has-lang") {
    const lang = await page.locator("html").getAttribute("lang");
    return lang ? `page language: ${lang}` : "no page language";
  }
  if (rule === "document-title") {
    const title = await page.title();
    return title ? `page title: "${title}"` : "no page title";
  }
  const snapshot = await page
    .locator(selector)
    .first()
    .ariaSnapshot({ timeout: 2000 })
    .catch(() => "");
  // "- button \"Search\":" plus its children: the first line describes the element itself.
  return snapshot.split("\n")[0].replace(/^- /, "").replace(/:$/, "") || "nothing";
}
