import { test, expect } from "@playwright/test";

test("importa o PDF exportado e permite desfazer e refazer após fechar Tools", async ({ page }) => {
  await page.goto("/");
  const tools = page.getByRole("button", { name: "Tools", exact: true });
  const panel = page.getByRole("region", { name: "Tools" });
  const pages = panel.locator("summary").filter({ hasText: "Páginas" });
  await tools.click();
  await panel.getByText("Nota adesiva", { exact: true }).click();
  await tools.click();
  const download = page.waitForEvent("download");
  await panel.getByText("PDF do quadro", { exact: true }).click();
  await page.getByLabel("Arquivo PDF").setInputFiles(await (await download).path());
  await expect(page.getByRole("dialog", { name: "Importação de PDF" })).toBeHidden();
  await tools.click();
  await expect(pages).toHaveText("Páginas · 1");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+z");
  await tools.click();
  await expect(pages).toHaveText("Páginas · 0");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+Shift+z");
  await tools.click();
  await expect(pages).toHaveText("Páginas · 1");
});

test("no celular, a nota permite digitar com as opções recolhidas", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Tools", exact: true }).click();
  await page.locator(".lesson").getByText("Nota adesiva", { exact: true }).click();
  await page.mouse.click(195, 425);
  const editor = page.locator(".text-editor");
  await expect(editor).toBeFocused();
  await editor.fill("Revisar a aula");
  const toggle = page.getByRole("button", { name: "Opções da nota" });
  await expect(toggle).toBeVisible();
  await expect(page.locator(".note-settings")).toBeHidden();
  await editor.press("Enter");
  await toggle.click();
  await expect(page.getByLabel("Largura da nota")).toBeVisible();
});

test("Tools não oferece Plano de aula e a nota muda de formato e tamanho", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Tools", exact: true }).click();
  const panel = page.getByRole("region", { name: "Tools" });
  await expect(panel.getByRole("button", { name: "Plano de aula" })).toHaveCount(0);
  await panel.getByRole("button", { name: "Nota adesiva" }).click();
  const area = await page.getByRole("region", { name: "Área de desenho" }).boundingBox();
  await page.mouse.click(area.x + area.width / 2, area.y + area.height / 2);
  const editor = page.locator(".text-editor");
  await editor.fill("Formato livre");
  await editor.press("Enter");
  await page.getByRole("button", { name: "Formato Oval" }).click();
  await expect(page.getByRole("button", { name: "Formato Oval" })).toHaveAttribute("aria-pressed", "true");
  const height = page.getByLabel("Altura da nota");
  await height.fill("320");
  await height.press("Enter");
  await expect(page.getByLabel("Altura da nota")).toHaveValue("320");
  const width = page.getByLabel("Largura da nota");
  await width.fill("400");
  await width.press("Enter");
  await expect(page.getByLabel("Largura da nota")).toHaveValue("400");
  await page.getByRole("button", { name: "Formato Balão" }).click();
  await expect(page.getByLabel("Altura da nota")).toHaveValue("320");
});
