import assert from "node:assert/strict";
import { test } from "node:test";
import {
  clampZoom, parseViewSettings, patternSize, pinchView, startPinch, stepZoom, touchPair, zoomView,
} from "../../src/utils/boardView.ts";

test("recupera preferências legadas e preserva o padrão pautado", () => {
  assert.equal(parseViewSettings(null).pattern, "grid");
  assert.equal(parseViewSettings("{").pattern, "grid");
  assert.equal(parseViewSettings('{"grid":false}').pattern, "none");
  const settings = parseViewSettings('{"pattern":"lines","grid":false,"zoom":150,"surface":20,"offset":{"x":4,"y":-20}}');
  assert.deepEqual(settings, { pattern: "lines", zoom: 150, surface: 20, offset: { x: 4, y: -20 } });
  assert.equal(parseViewSettings('{"pattern":"invalid","grid":true}').pattern, "grid");
});

test("zoom por roda, botões e pinça respeita os mesmos limites", () => {
  assert.equal(clampZoom(0), 1);
  assert.equal(clampZoom(900), 500);
  assert.equal(stepZoom(115, 1), 125);
  assert.equal(stepZoom(115, -1), 100);
  assert.deepEqual(zoomView({ zoom: 100, offset: { x: 0, y: 0 } }, 200, { x: 20, y: 40 }), {
    zoom: 200, offset: { x: -20, y: -40 },
  });
});

test("pinça preserva a âncora entre os dedos e permite deslocamento simultâneo", () => {
  assert.equal(touchPair([{x: 0, y: 0}]), undefined);
  const start = startPinch(touchPair([{ x: 50, y: 50 }, { x: 150, y: 50 }]), { x: 10, y: 10 }, 1);
  assert.deepEqual(pinchView(start, touchPair([{ x: 0, y: 80 }, { x: 200, y: 80 }])), {
    zoom: 200, offset: { x: -80, y: 0 },
  });
  assert.equal(pinchView(start, touchPair([{ x: 0, y: 0 }, { x: 2000, y: 0 }])).zoom, 500);
});

test("linhas e grade acompanham a escala do quadro", () => {
  assert.equal(patternSize("lines", 1), "100% 32px");
  assert.equal(patternSize("lines", 2), "100% 64px");
  assert.equal(patternSize("grid", 2), "40px 40px");
  assert.equal(patternSize("lines", .01), "100% 4px");
});
