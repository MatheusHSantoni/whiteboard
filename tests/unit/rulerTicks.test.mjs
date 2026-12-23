import { test } from "node:test";
import assert from "node:assert/strict";
import { rulerTicks } from "../../src/components/Canvas/rulerTicks.ts";

test("réguas acompanham a escala e mantêm distância legível entre números", () => {
  for (let percent = 1; percent <= 500; percent++) {
    const scale = percent / 100;
    const ticks = rulerTicks(900, -213.5, scale);
    const labels = ticks.filter(t => t.label);
    assert.ok(labels.length >= 4);
    assert.ok(labels[1].position - labels[0].position >= 59.999);
    for (const tick of labels) {
      assert.ok(Math.abs(tick.position - (Number(tick.label) * scale - 213.5)) < 1e-6);
    }
  }
});

test("as duas direções de deslocamento preservam as coordenadas do quadro", () => {
  const marks = rulerTicks(600, 200, 1);
  assert.equal(marks.find(t => t.label === "-100").position, 100);
  assert.equal(marks.find(t => t.label === "0").position, 200);
  assert.equal(rulerTicks(600, -200, 1)[0].label, "200");
});
