/** WCAG relative luminance of a #rrggbb colour. */
function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * The user's accent as the manager's own controls wear it. They pick it for
 * their widgets and can pick anything, so it is lifted when it would vanish on
 * a dark window, and whatever sits on top of it is chosen to stay readable.
 */
export function accentTones(hex: string) {
  const l = luminance(hex);
  const fill = l < 0.12 ? `color-mix(in oklab, ${hex} 60%, #fff)` : hex;
  return {
    fill,
    /** text and icons on the fill */
    on: l < 0.12 || l > 0.19 ? `color-mix(in oklab, ${hex} 14%, #0a0a0b)` : "#fff",
    /** the accent as text on the window */
    text: `color-mix(in oklab, ${fill} 72%, #fff)`,
  };
}
