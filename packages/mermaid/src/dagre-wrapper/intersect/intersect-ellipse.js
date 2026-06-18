/**
 * Calculates the intersection point on the perimeter of an ellipse given its center, radii, and a target point.
 *
 * @param node The center of the ellipse containing x and y coordinates
 * @param rx The horizontal radius of the ellipse
 * @param ry The vertical radius of the ellipse
 * @param point A point defining the direction from the center to the intersection
 * @returns An object with x and y properties representing the intersection coordinates
 */
function intersectEllipse(node, rx, ry, point) {
  // Formulae from: https://mathworld.wolfram.com/Ellipse-LineIntersection.html

  const cx = node.x;
  const cy = node.y;

  const px = cx - point.x;
  const py = cy - point.y;

  const det = Math.sqrt(rx * rx * py * py + ry * ry * px * px);

  let dx = Math.abs((rx * ry * px) / det);
  if (point.x < cx) {
    dx = -dx;
  }
  let dy = Math.abs((rx * ry * py) / det);
  if (point.y < cy) {
    dy = -dy;
  }

  return { x: cx + dx, y: cy + dy };
}

export default intersectEllipse;
