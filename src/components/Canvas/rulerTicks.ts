export function rulerTicks(length: number, offset: number, scale: number) {
  // Keep major labels at least 60 screen pixels apart at any zoom.
  const minimum = 60 / scale;
  const base = 10 ** Math.floor(Math.log10(minimum));
  const major = [1, 2, 5, 10].find(n => n * base >= minimum)! * base;
  const step = major / 10;
  const spacing = step * scale;
  const first = Math.ceil(-offset / spacing);
  return Array.from({ length: Math.ceil(length / spacing) + 1 }, (_, i) => {
    const index = first + i;
    return {
      position: offset + index * spacing,
      label: index % 10 === 0 ? String(index * step) : "",
      size: index % 10 === 0 ? 8 : index % 5 === 0 ? 5 : 3,
    };
  });
}
