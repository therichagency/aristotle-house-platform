import "server-only";

/** Prints a URL to PDF with headless Chrome. Local: system Chrome. Vercel: @sparticuz/chromium. */
export async function printToPdf(url: string, extraHeaders: Record<string, string> = {}) {
  const puppeteer = (await import("puppeteer-core")).default;
  let executablePath = process.env.CHROME_PATH;
  let args = ["--no-sandbox", "--disable-dev-shm-usage", "--font-render-hinting=none"];
  if (process.env.VERCEL || !executablePath) {
    const chromium = (await import("@sparticuz/chromium")).default;
    executablePath = await chromium.executablePath();
    args = chromium.args;
  }
  const browser = await puppeteer.launch({ executablePath, args, headless: true });
  try {
    const page = await browser.newPage();
    if (Object.keys(extraHeaders).length) await page.setExtraHTTPHeaders(extraHeaders);
    await page.setViewport({ width: 1123, height: 794 });
    const res = await page.goto(url, { waitUntil: "networkidle0", timeout: 45000 });
    if (!res || !res.ok()) throw new Error(`Render page returned ${res?.status()}`);
    await page.evaluateHandle("document.fonts.ready");
    return await page.pdf({ printBackground: true, preferCSSPageSize: true });
  } finally {
    await browser.close();
  }
}
