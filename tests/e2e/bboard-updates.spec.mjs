import { test, expect } from "@playwright/test";

test("identidade visual, fundos exclusivos e persistência do pautado", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("status")).toHaveText("Salvo neste navegador");
  await expect(page).toHaveTitle("Bboard");
  const logo = page.locator(".studio-brand img");
  await expect(logo).toBeVisible();
  await expect.poll(() => logo.evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
  const icon = await page.locator('link[rel="icon"]').getAttribute("href");
  expect(icon).toBe("/logo.png");
  const response = await page.request.get("/manifest.webmanifest");
  expect((await response.json()).name).toBe("Bboard");

  const actions = page.getByText("Ações do quadro", { exact: true });
  const canvas = page.locator(".quadro");
  await actions.click();
  const grid = page.getByRole("checkbox", { name: "Mostrar grade" });
  const lines = page.getByRole("checkbox", { name: "Mostrar linhas" });
  await lines.check();
  await expect(grid).not.toBeChecked();
  await expect(canvas).toHaveCSS("background-image", /linear-gradient/);
  await expect(canvas).toHaveCSS("background-size", "100% 32px");
  await grid.check();
  await expect(lines).not.toBeChecked();
  await expect(canvas).toHaveCSS("background-image", /radial-gradient/);
  await grid.uncheck();
  await expect(canvas).toHaveCSS("background-image", "none");
  await lines.check();
  await expect.poll(() => page.evaluate(() => Object.entries(globalThis.localStorage)
    .filter(([key]) => key.endsWith(":settings"))
    .some(([, value]) => JSON.parse(value).pattern === "lines"))).toBe(true);
  await page.reload();
  await expect(page.locator(".quadro")).toHaveAttribute("data-pattern", "lines");
  await expect(page.locator(".quadro")).toHaveCSS("background-image", /linear-gradient/);
});

test.describe("toque em tablet", () => {
  test.use({ hasTouch: true, viewport: { width: 1024, height: 768 } });
  for (const penOnly of [false, true]) {
    test(`pinça com contatos amplos e rejeição da palma ${penOnly ? "ativada" : "desativada"}`, async ({ page, context, browserName }) => {
      test.skip(browserName !== "chromium", "Simulação de multitoque usa CDP do Chromium");
      await page.goto("/");
      await expect(page.getByRole("status")).toHaveText("Salvo neste navegador");
      if (penOnly) {
        await page.getByText("Ações do quadro", { exact: true }).click();
        await page.getByRole("checkbox", { name: "Rejeitar toque da palma" }).check();
        await page.getByText("Ações do quadro", { exact: true }).click();
      }
      const canvas = page.locator(".quadro");
      const bounds = await canvas.boundingBox();
      const x = bounds.x + bounds.width / 2;
      const y = bounds.y + bounds.height / 2;
      const client = await context.newCDPSession(page);
      const point = (id, dx, dy = 0) => ({ id, x: x + dx, y: y + dy, radiusX: 30, radiusY: 30 });
      await page.keyboard.press("Alt+p");
      await client.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point(1, -50), point(2, 50)] });
      await client.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [point(1, -95), point(2, 95)] });
      await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await expect.poll(async () => Number.parseFloat(await canvas.evaluate(el => globalThis.getComputedStyle(el).backgroundSize))).toBeGreaterThan(25);
      // Uma segunda pinça precisa funcionar sem herdar os ponteiros da primeira.
      const initialSize = Number.parseFloat(await canvas.evaluate(el => globalThis.getComputedStyle(el).backgroundSize));
      await client.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point(1, -95), point(2, 95)] });
      await client.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [point(1, -50), point(2, 50)] });
      await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await expect.poll(async () => Number.parseFloat(await canvas.evaluate(el => globalThis.getComputedStyle(el).backgroundSize))).toBeLessThan(initialSize);
      // Nenhum dos gestos deve persistir um traço acidental.
      await expect.poll(() => page.evaluate(() => new Promise((resolve, reject) => {
        const open = globalThis.indexedDB.open("whiteboard");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const transaction = db.transaction("boards", "readonly");
          const read = transaction.objectStore("boards").get("default");
          read.onsuccess = () => resolve(read.result ?? []);
          read.onerror = () => reject(read.error);
          transaction.oncomplete = () => db.close();
        };
      }))).toEqual([]);
      await client.detach();
    });
  }
});
