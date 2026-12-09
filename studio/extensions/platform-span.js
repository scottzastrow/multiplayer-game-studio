// Paint chooses a direction from the stroke. Resize keeps its original direction
// even if the cursor crosses the opposite edge. The fixed end never moves.
export function platformSpan(anchor, end, { direction, limit, minimum, step = 1, maxWidth = limit }) {
  if (anchor < 0 || anchor > limit || ![-1, 1].includes(direction)) return null;
  const available = direction < 0 ? anchor : limit - anchor;
  const max = Math.floor(Math.min(available, maxWidth) / step) * step;
  const min = Math.ceil(minimum / step) * step;
  if (max < min) return null;
  const requested = Math.round(direction * (end - anchor) / step) * step;
  const width = Math.max(min, Math.min(requested, max));
  return { x: direction < 0 ? anchor - width : anchor, width };
}
