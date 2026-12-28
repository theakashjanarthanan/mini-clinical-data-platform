import { flushSync } from "react-dom";

let current: ViewTransition | undefined;
const root = document.documentElement;

// A fixed grain profile travels with the edge. Regenerating it on every
// frame would make the paper look like flickering noise.
function tearFrames(button: HTMLElement) {
  const rect = button.getBoundingClientRect();
  const x = rect.left + rect.width / 2,
    y = rect.top + rect.height / 2;
  const w = innerWidth,
    h = innerHeight;
  const diagonal = Math.hypot(w, h);
  const k = Math.SQRT1_2;
  const length = (w + h) * k;
  const step = Math.max(3, length / 470);
  const edge: { t: number; depth: number; thickness: number }[] = [];
  let seed = 371;
  function noise() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296 - 0.5;
  }
  for (let u = -w * k - 100; u <= h * k + 100; u += step) {
    const t = u + step * 0.6 * noise();
    const depth =
      7 * Math.sin(t / 51) +
      4 * Math.sin(t / 17) +
      2.8 * Math.sin(t / 6) +
      noise() * 7;
    edge.push({ t, depth, thickness: 1 + Math.abs(noise()) * 5 });
  }
  // Coordinates along the diagonal travel axis and its perpendicular.
  const point = (t: number, d: number) =>
    (x + (t - d) * k).toFixed(1) + "px " + (y + (t + d) * k).toFixed(1) + "px";
  function frame(distance: number, scale: number) {
    const front: string[] = [],
      rim: string[] = [];
    for (const { t, depth, thickness } of edge) {
      const d = distance + scale * (depth - (0.21 * t * t) / diagonal);
      front.push(point(t * scale, d));
      rim.push(point(t * scale, d + thickness * scale));
    }
    const back = [
      point(diagonal * scale, -diagonal * scale),
      point(-diagonal * scale, -diagonal * scale),
    ];
    return {
      reveal: "polygon(" + front.concat(back).join(",") + ")",
      paper: "polygon(" + front.concat(rim.reverse()).join(",") + ")",
    };
  }
  const travel = length + 0.14 * diagonal + 32;
  return [
    { ...frame(0, 0), offset: 0 },
    { ...frame(travel * 0.09, 0.34), offset: 0.09 },
    { ...frame(travel * 0.34, 1), offset: 0.34 },
    { ...frame(travel, 1), offset: 1 },
  ];
}

export function changeTheme(button: HTMLElement, commit: () => void) {
  current?.skipTransition();
  if (
    !document.startViewTransition ||
    matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    commit();
    return;
  }
  const frames = tearFrames(button);
  root.classList.add("tearing");
  const transition = document.startViewTransition(() => flushSync(commit));
  const layers: Animation[] = [];
  current = transition;
  transition.ready
    .then(() => {
      if (current !== transition) return;
      for (const layer of ["reveal", "paper"] as const) {
        layers.push(
          root.animate(
            frames.map((frame) => ({
              clipPath: frame[layer],
              offset: frame.offset,
            })),
            {
              pseudoElement:
                layer === "paper"
                  ? "::view-transition-new(paper)"
                  : "::view-transition-new(root)",
              duration: 980,
              easing: "cubic-bezier(.32,.08,.58,1)",
              fill: "both",
            },
          ),
        );
      }
    })
    .catch(() => transition.skipTransition());
  transition.finished.finally(() => {
    for (const layer of layers) layer.cancel();
    if (current === transition) {
      current = undefined;
      root.classList.remove("tearing");
    }
  });
}
