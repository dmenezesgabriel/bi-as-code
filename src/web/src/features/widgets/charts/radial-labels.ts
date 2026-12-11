/** Past this many axes the names shrink so the grid stays legible. */
const MANY_AXES = 10;
/** Past this many angle labels the names rotate so neighbours clear. */
const CROWDED_ANGLE_AXIS = 8;
const AXIS_NAME_FONT = 12;
const CROWDED_AXIS_NAME_FONT = 10;
/** The longest axis name the grid draws before it is elided. */
const AXIS_NAME_LIMIT = 20;
/** The longest line an axis name draws before it wraps. */
const AXIS_NAME_LINE_LIMIT = 10;
/** Degrees an angle axis rotates its labels when they crowd. */
const CROWDED_ROTATION_DEG = 45;

/**
 * The font size a radial axis draws its names at: one point smaller once
 * the axes crowd, so long names do not overlap the grid.
 *
 * @example
 * axisNameFont(11); // 10
 */
export function axisNameFont(count: number): number {
  return count > MANY_AXES ? CROWDED_AXIS_NAME_FONT : AXIS_NAME_FONT;
}

/**
 * The rotation an angle axis gives its names: flat until they crowd, then
 * diagonal so neighbouring labels clear each other.
 *
 * @example
 * axisRotation(9); // 45
 */
export function axisRotation(count: number): number {
  return count > CROWDED_ANGLE_AXIS ? CROWDED_ROTATION_DEG : 0;
}

/**
 * An axis name elided past the limit, so two long names cannot collide.
 *
 * @example
 * truncateAxisName("a".repeat(25)); // "aaaaaaaaaaaaaaaaaaaa..."
 */
export function truncateAxisName(name: string | undefined): string {
  if (name === undefined) return "";
  if (name.length <= AXIS_NAME_LIMIT) return name;
  return `${name.slice(0, AXIS_NAME_LIMIT)}...`;
}

/**
 * Wraps an axis name into lines no wider than the line limit: a radar draws
 * its names outside the grid, so an unwrapped name runs past a phone-width
 * host's edge and the host's clip cuts the stage's own name. Words stay
 * whole (the 20-character elision applies first); a single word wider than
 * a line is elided rather than drawn past the edge. Data whitespace is
 * collapsed, so a newline in a category cannot add a line of its own.
 *
 * @example
 * wrapAxisName("Viewed a product"); // "Viewed a\nproduct"
 */
export function wrapAxisName(name: string | undefined): string {
  const words = truncateAxisName(name).replace(/\s+/g, " ").trim().split(" ");
  const lines: string[] = [];
  for (const word of words) {
    if (word === "") continue;
    if (word.length > AXIS_NAME_LINE_LIMIT) {
      lines.push(`${word.slice(0, AXIS_NAME_LINE_LIMIT - 1)}\u2026`);
      continue;
    }
    const last = lines[lines.length - 1];
    if (
      last !== undefined &&
      last.length + 1 + word.length <= AXIS_NAME_LINE_LIMIT
    ) {
      lines[lines.length - 1] = `${last} ${word}`;
      continue;
    }
    lines.push(word);
  }
  return lines.join("\n");
}
