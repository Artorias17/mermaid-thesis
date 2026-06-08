// cspell:ignore Hegemann Wybrow penult
import {
  collectNodeRectEntries,
  dedupeConsecutivePoints,
  isHorizontalSegment,
  isVerticalSegment,
  orthogonalSegmentsStrictlyCross as segmentsCross,
  pointInsideRect,
  rectOfNodeBounds,
  sameX,
  sameY,
  segmentHitsAnyRect,
} from './geometry.js';
import type { Point } from './geometry.js';

/**
 * Iter 16 — collapse a short terminal stub at an edge's destination by
 * retargeting the destination face and dropping the corner. See the call-
 * site comment in `applySwimlaneDirectionTransform` for the user report and
 * paper backing (Siebenhaller `21f7ca55`; precedent in the retired
 * stale-port-offset straightener, Hegemann-Wolff `b65b3d45`).
 *
 * Shape handled:
 *   ... → prev → penult → end
 *                ~~~~~~~~~~~~~
 *                penult perpendicular to last; `|end - penult| < MIN_STUB`.
 *
 * Rewrite:
 *   ... → prev' → end'
 *   where prev' keeps prev's "far" coordinate and adopts the destination's
 *   face-center on the other axis, and end' is the destination face-center
 *   on the approach axis (i.e. bottom/top when penult is vertical;
 *   left/right when penult is horizontal — face chosen opposite to the
 *   approach direction).
 *
 * Safety:
 *   - Reject when the new prev'→end' segment would enter any real-node
 *     rect (excluding the dst itself), any label rect, or cross an
 *     existing segment of a different edge (excluding its own segments).
 *   - Reject when the new prev' lies inside the src node's rect.
 *   - Only applied to the dst end; applying symmetrically on src
 *     would need identical safety accounting and is out of scope here.
 */
export        /**
        * Determines if an edge is eligible for stub collapse by verifying point count, segment lengths, orthogonality of the final segments, and destination node validity.
        *
        * @param edge 
        * @param nodeByIdMap 
        * @param realNodeRects 
        * @param labelRects 
        * @param MIN_STUB 
        * @param EPS_LOCAL 
        * @param BUFFER 
        * @returns True if the edge satisfies all geometric and structural constraints for stub collapse; false otherwise.
        */
       function validateEdgeForStubCollapse(
  edge: any,
  nodeByIdMap: Map<string, any>,
  realNodeRects: any[],
  labelRects: any[],
  MIN_STUB: number,
  EPS_LOCAL: number,
  BUFFER: number
): boolean {
  if ((edge as { isLayoutOnly?: boolean }).isLayoutOnly) {
    return false;
  }
  const rawPts = (edge as { points?: PointLite[] }).points;
  if (!rawPts || rawPts.length < 4) {
    return false;
  }
  const pts = dedupeConsecutivePoints(rawPts, EPS_LOCAL);
  if (pts.length < 4) {
    return false;
  }
  const nLast = pts.length - 1;
  const endPt = pts[nLast];
  const penultPt = pts[nLast - 1];
  const prevPt = pts[nLast - 2];
  const lastDx = endPt.x - penultPt.x;
  const lastDy = endPt.y - penultPt.y;
  const lastLen = Math.hypot(lastDx, lastDy);
  if (lastLen >= MIN_STUB || lastLen < EPS_LOCAL) {
    return false;
  }
  const penultDx = penultPt.x - prevPt.x;
  const penultDy = penultPt.y - prevPt.y;
  const penultLen = Math.hypot(penultDx, penultDy);
  if (penultLen < EPS_LOCAL) {
    return false;
  }
  const lastIsHoriz = isHorizontalSegment(penultPt, endPt, EPS_LOCAL);
  const lastIsVert = isVerticalSegment(penultPt, endPt, EPS_LOCAL);
  const penultIsHoriz = isHorizontalSegment(prevPt, penultPt, EPS_LOCAL);
  const penultIsVert = isVerticalSegment(prevPt, penultPt, EPS_LOCAL);
  if (!((lastIsHoriz && penultIsVert) || (lastIsVert && penultIsHoriz))) {
    return false;
  }
  const dstId = (edge as { end?: string }).end;
  const dst = dstId ? nodeByIdMap.get(dstId) : undefined;
  if (!dst) {
    return false;
  }
  const dstRect = rectOfNodeBounds(dst);
  if (!dstRect) {
    return false;
  }
  return true;
}

/**
 * Calculates stub collapse data for an edge by analyzing its path points and destination node bounds. It deduplicates points, determines the approach direction (vertical or horizontal), and computes adjusted connection points to align with the destination node's edges.
 *
 * @param edge 
 * @param nodeByIdMap 
 * @param realNodeRects 
 * @param labelRects 
 * @param MIN_STUB 
 * @param EPS_LOCAL 
 * @param BUFFER 
 * @returns An object containing deduplicated points (pts), source/destination IDs (srcId, dstId), destination node rectangle (dstRect), and calculated new previous (newPrev) and end (newEnd) points.
 */
function calculateStubCollapseData(
  edge: any,
  nodeByIdMap: Map<string, any>,
  realNodeRects: any[],
  labelRects: any[],
  MIN_STUB: number,
  EPS_LOCAL: number,
  BUFFER: number
): { pts: PointLite[]; dstId?: string; srcId?: string; dstRect: any; newPrev?: { x: number; y: number }; newEnd?: { x: number; y: number } } {
  const rawPts = (edge as { points?: PointLite[] }).points;
  const pts = dedupeConsecutivePoints(rawPts, EPS_LOCAL);
  const nLast = pts.length - 1;
  const endPt = pts[nLast];
  const penultPt = pts[nLast - 1];
  const prevPt = pts[nLast - 2];
  const penultDx = penultPt.x - prevPt.x;
  const penultDy = penultPt.y - prevPt.y;
  const penultIsVert = isVerticalSegment(prevPt, penultPt, EPS_LOCAL);
  const dstId = (edge as { end?: string }).end;
  const srcId = (edge as { start?: string }).start;
  const dst = dstId ? nodeByIdMap.get(dstId) : undefined;
  const dstCx = (dst as { x?: number }).x ?? 0;
  const dstCy = (dst as { y?: number }).y ?? 0;
  const dstRect = rectOfNodeBounds(dst);
  let newPrev: { x: number; y: number } | undefined;
  let newEnd: { x: number; y: number } | undefined;
  if (penultIsVert) {
    const approachFromBelow = penultDy < 0;
    newPrev = { x: dstCx, y: prevPt.y };
    newEnd = { x: dstCx, y: approachFromBelow ? dstRect.bottom : dstRect.top };
  } else {
    const approachFromLeft = penultDx > 0;
    newPrev = { x: prevPt.x, y: dstCy };
    newEnd = { x: approachFromLeft ? dstRect.right : dstRect.left, y: dstCy };
  }
  return { pts, dstId, srcId, dstRect, newPrev, newEnd };
}

/**
 * Validates a new path segment against nodes, labels, and existing edges to ensure no collisions or intersections occur during routing.
 *
 * @param pts 
 * @param newPrev 
 * @param newEnd 
 * @param edge 
 * @param edges 
 * @param nodeByIdMap 
 * @param realNodeRects 
 * @param labelRects 
 * @param srcId 
 * @param dstId 
 * @param EPS_LOCAL 
 * @param BUFFER 
 * @returns boolean indicating whether the segment is valid (true) or if a collision was detected (false)
 */
function checkAllCollisions(
  pts: PointLite[],
  newPrev: { x: number; y: number },
  newEnd: { x: number; y: number },
  edge: any,
  edges: any[],
  nodeByIdMap: Map<string, any>,
  realNodeRects: any[],
  labelRects: any[],
  srcId?: string,
  dstId?: string,
  EPS_LOCAL: number,
  BUFFER: number
): boolean {
  if (segmentHitsAnyRect(newPrev, newEnd, realNodeRects, dstId ? [dstId] : [], -BUFFER)) {
    return false;
  }
  if (segmentHitsAnyRect(newPrev, newEnd, labelRects, [], -BUFFER)) {
    return false;
  }
  if (srcId) {
    const src = nodeByIdMap.get(srcId);
    const srcRect = src ? rectOfNodeBounds(src) : undefined;
    if (srcRect && pointInsideRect(newPrev, srcRect, BUFFER)) {
      return false;
    }
  }
  const nLast = pts.length - 1;
  const ownSegmentKey = (a: PointLite, b: PointLite) =>
    `${a.x.toFixed(3)},${a.y.toFixed(3)}|${b.x.toFixed(3)},${b.y.toFixed(3)}`;
  const selfSegments = new Set<string>();
  for (let i = 0; i < pts.length - 1; i++) {
    selfSegments.add(ownSegmentKey(pts[i], pts[i + 1]));
  }
  if (checkSegmentCrossesOtherEdge(newPrev, newEnd, edge, edges, selfSegments, ownSegmentKey, EPS_LOCAL)) {
    return false;
  }
  if (nLast - 3 >= 0) {
    const beforePrev = pts[nLast - 3];
    const endpointIds = [srcId, dstId].filter((id): id is string => Boolean(id));
    if (segmentHitsAnyRect(beforePrev, newPrev, realNodeRects, endpointIds, -BUFFER)) {
      return false;
    }
    if (checkSegmentCrossesOtherEdge(beforePrev, newPrev, edge, edges, selfSegments, ownSegmentKey, EPS_LOCAL)) {
      return false;
    }
  }
  return true;
}

/**
 * Checks if the line segment defined by from and to intersects with any segment of other edges in the provided list, excluding the current edge, layout-only edges, and self-referential segments.
 *
 * @param from 
 * @param to 
 * @param edge 
 * @param edges 
 * @param selfSegments 
 * @param ownSegmentKey 
 * @param EPS_LOCAL 
 * @returns True if the segment crosses another valid edge segment; false otherwise.
 */
function checkSegmentCrossesOtherEdge(
  from: PointLite,
  to: PointLite,
  edge: any,
  edges: any[],
  selfSegments: Set<string>,
  ownSegmentKey: (a: PointLite, b: PointLite) => string,
  EPS_LOCAL: number
): boolean {
  for (const other of edges) {
    if (other === edge) {
      continue;
    }
    if ((other as { isLayoutOnly?: boolean }).isLayoutOnly) {
      continue;
    }
    const oPts = (other as { points?: PointLite[] }).points;
    if (!oPts || oPts.length < 2) {
      continue;
    }
    for (let i = 0; i < oPts.length - 1; i++) {
      const a = oPts[i];
      const b = oPts[i + 1];
      if (selfSegments.has(ownSegmentKey(a, b))) {
        continue;
      }
      if (segmentsCross(from, to, a, b, EPS_LOCAL)) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Updates the points array of an edge object by replacing the last two points with new coordinates.
 *
 * @param edge 
 * @param pts 
 * @param newPrev 
 * @param newEnd 
 */
function updateEdgePoints(
  edge: any,
  pts: PointLite[],
  newPrev: { x: number; y: number },
  newEnd: { x: number; y: number }
): void {
  const nLast = pts.length - 1;
  const head = pts.slice(0, nLast - 2);
  const newPts = [...head, newPrev, newEnd];
  (edge as { points: PointLite[] }).points = newPts;
}

/**
 * 
 *
 * @returns unknown
 */
function repositionLabel(
  edge: any,
  nodeByIdMap: Map<string, any>,
  newPrev: { x: number; y: number },
  newEnd: { x: number; y: number },
  EPS_LOCAL: number
): void {
  const labelId = (edge as { labelNodeId?: string }).labelNodeId;
  if (!labelId) {
    return;
  }
  const labelNode = nodeByIdMap.get(labelId);
  if (!labelNode) {
    return;
  }
  const lw = (labelNode as { width?: number }).width ?? 0;
  const lh = (labelNode as { height?: number }).height ?? 0;
  if (lw <= 0 || lh <= 0) {
    return;
  }
  const newPts = (edge as { points: PointLite[] }).points;
  let bestMidX: number | undefined;
  let bestMidY: number | undefined;
  let bestLen = -1;
  for (let i = 0; i < newPts.length - 1; i++) {
    const a = newPts[i];
    const b = newPts[i + 1];
    const segLen = Math.hypot(b.x - a.x, b.y - a.y);
    const isHoriz = sameY(a, b, EPS_LOCAL);
    const isVert = sameX(a, b, EPS_LOCAL);
    const fits = (isHoriz && segLen >= lw + 2) || (isVert && segLen >= lh + 2);
    if (!fits) {
      continue;
    }
    if (segLen > bestLen) {
      bestLen = segLen;
      bestMidX = (a.x + b.x) / 2;
      bestMidY = (a.y + b.y) / 2;
    }
  }
  if (bestMidX !== undefined && bestMidY !== undefined) {
    (labelNode as { x: number }).x = bestMidX;
    (labelNode as { y: number }).y = bestMidY;
  }
}

/**
 * Iterates through edges to collapse short, perpendicular terminal stubs by extending the preceding segment to the destination node boundary, validating against collisions and updating label positions.
 *
 * @param edges Array of edge objects containing path points and metadata to be processed.
 * @param nodeByIdMap Map of node identifiers to node objects for geometry and bounds lookup.
 */
function collapseShortTerminalStub(edges: any[], nodeByIdMap: Map<string, any>): void {
  const MIN_STUB = 10;
  const EPS_LOCAL = 1e-3;
  const BUFFER = 2;

  type PointLite = Point;

  const { realNodeRects, labelNodeRects: labelRects } = collectNodeRectEntries(
    nodeByIdMap.values()
  );

  for (const edge of edges) {
    if (!validateEdgeForStubCollapse(edge, nodeByIdMap, realNodeRects, labelRects, MIN_STUB, EPS_LOCAL, BUFFER)) {
      continue;
    }

    const { pts, dstId, srcId, dstRect, newPrev, newEnd } = calculateStubCollapseData(
      edge, nodeByIdMap, realNodeRects, labelRects, MIN_STUB, EPS_LOCAL, BUFFER
    );

    if (!newPrev || !newEnd) {
      continue;
    }

    if (!checkAllCollisions(pts, newPrev, newEnd, edge, edges, nodeByIdMap, realNodeRects, labelRects, srcId, dstId, EPS_LOCAL, BUFFER)) {
      continue;
    }

    updateEdgePoints(edge, pts, newPrev, newEnd);
    repositionLabel(edge, nodeByIdMap, newPrev, newEnd, EPS_LOCAL);
  }
}
