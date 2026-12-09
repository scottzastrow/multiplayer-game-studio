function collisionLimit(position, target, orthogonal, radius, rect, axis) {
  const rectOrthogonalStart = axis === "x" ? rect.y : rect.x;
  const rectOrthogonalEnd = rectOrthogonalStart + (axis === "x" ? rect.height : rect.width);
  const distance = orthogonal < rectOrthogonalStart ? rectOrthogonalStart - orthogonal
    : orthogonal > rectOrthogonalEnd ? orthogonal - rectOrthogonalEnd : 0;
  if (distance >= radius) return target;
  const margin = Math.sqrt(radius * radius - distance * distance);
  const rectStart = axis === "x" ? rect.x : rect.y;
  const rectEnd = rectStart + (axis === "x" ? rect.width : rect.height);
  if (target > position) {
    const edge = rectStart - margin;
    return position <= edge && target > edge ? Math.min(target, edge) : target;
  }
  const edge = rectEnd + margin;
  return position >= edge && target < edge ? Math.max(target, edge) : target;
}

export function createCircleMover(baseMove, exactCollisions) {
  if (!exactCollisions.length) return baseMove;
  return (position, delta, radius) => {
    let result = { ...position };
    for (const axis of ["x", "y"]) {
      if (!delta[axis]) continue;
      const step = axis === "x" ? { x: delta.x, y: 0 } : { x: 0, y: delta.y };
      const candidate = baseMove(result, step, radius);
      const orthogonal = axis === "x" ? result.y : result.x;
      const limited = exactCollisions.reduce((target, rect) =>
        collisionLimit(result[axis], target, orthogonal, radius, rect, axis), candidate[axis]);
      result = { ...candidate, [axis]: limited };
    }
    return result;
  };
}
