/**
 * Reference for every "×" parameter: output = base(position) × scale, computed afresh whenever either changes.
 * Never multiply the previous output, never write the output only once, and read the scale back from the output.
 */
export function createScaledLight(base: (position: number) => number) {
  let position = 0, scale = 1, output = base(0);
  const update = () => { output = base(position) * scale; };
  return {
    move(next: number) { position = next; update(); },
    setScale(next: number) { scale = next; update(); },
    output: () => output,
    read: () => output / base(position),
  };
}
