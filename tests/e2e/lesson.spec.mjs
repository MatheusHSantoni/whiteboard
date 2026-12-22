import {test,expect} from "@playwright/test";
import {readFile} from "node:fs/promises";

test("cria uma nota, abre camadas e exporta a página em PDF",async({page})=>{
  await page.goto("/");
  const button = name => page.getByRole("button",{name,exact:true});
  await button("Tools").click();
  await page.getByRole("region", { name: "Tools" }).getByRole("button", { name: "Nota adesiva" }).click();
  await page.getByText("Ações do quadro",{exact:true}).click();
  await button("Objetos e camadas").click();
  await expect(page.getByRole("dialog").getByText(/Minha nota/)).toBeVisible();
  await button("Concluir").click();
  await button("Tools").click();
  await page.locator(".lesson summary").filter({hasText:"Páginas"}).click();
  await button("Salvar área").click();
  const event=page.waitForEvent("download");
  await button("PDF das páginas").click();
  const file=await event;
  const bytes=await readFile(await file.path());
  expect(bytes.subarray(0,8).toString()).toBe("%PDF-1.4");
  expect(bytes.toString("latin1")).toContain("/Count 1 ");
  await page.reload();
  await button("Tools").click();
  await expect(page.locator(".lesson")).toContainText("Páginas · 1");
});

test("biblioteca local abre e filtra quadros",async({page})=>{
  await page.goto("/");
  await page.getByLabel("Novo quadro").first().click();
  await page.getByRole("button",{name:"Biblioteca e lixeira"}).click();
  const library=page.getByRole("dialog",{name:"Biblioteca"});
  await expect(library.locator("article").first()).toBeVisible();
  await library.getByLabel("Buscar quadro").fill("zzz-sem-resultados");
  await expect(library.getByText("Nenhum quadro encontrado.")).toBeVisible();
});

test("campo cabe na tela e dois toques reabrem o texto",async({browser})=>{
  const context=await browser.newContext({viewport:{width:320,height:640},hasTouch:true});
  try {
    const page=await context.newPage();
    await page.goto("http://127.0.0.1:4173");
    await page.waitForSelector("canvas");
    await page.keyboard.press("Alt+t");
    await page.touchscreen.tap(110,300);
    const input=page.locator(".text-editor");
    await expect(input).toBeVisible();
    const box=await input.boundingBox();
    expect(box.x+box.width).toBeLessThanOrEqual(320);
    await input.fill("Teste");
    await input.press("Enter");
    await page.keyboard.press("Alt+v");
    await page.touchscreen.tap(121,313);
    await page.touchscreen.tap(121,313);
    await expect(input).toBeVisible();
  } finally { await context.close(); }
});
