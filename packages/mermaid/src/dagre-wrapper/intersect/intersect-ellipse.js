/**
 * Calculates the intersection point on the perimeter of an ellipse defined by a center node and radii, relative to a given point.
 *
 * @param node center of the ellipse with x and y properties
 * @param rx horizontal radius of the ellipse
 * @param ry vertical radius of the ellipse
 * @param point reference point to determine intersection direction
 * @returns object with x and y properties representing the intersection coordinates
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
