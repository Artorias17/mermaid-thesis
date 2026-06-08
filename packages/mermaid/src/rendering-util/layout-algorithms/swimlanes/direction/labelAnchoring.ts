// cspell:ignore Helmers Wybrow
import type { Edge, Node } from '../../../types.js';
import {
  inflateRect,
  rectContainsRect,
  rectFromCenterSize,
  rectOfNodeBounds,
  rectsOverlap,
  segmentBoundsOverlapRect,
} from './geometry.js';
import type { RectBounds } from './geometry.js';

const EPS = 1e-3;

export        /**
        * Iterates through an array of edges, filtering out layout-only edges and those with fewer than two points, then decomposes the remaining edges into individual line segments.
        *
        * @param edges 
        * @returns An array of objects representing line segments, each containing the edge ID and the coordinates for the start (p1) and end (p2) points.
        */
       function buildAllEdgeSegments(edges: Edge[]): { edgeId: string; p1: { x: number; y: number }; p2: { x: number; y: number } }[] {
  const allEdgeSegments: { edgeId: string; p1: { x: number; y: number }; p2: { x: number; y: number } }[] = [];
  for (const other of edges) {
    if (other.isLayoutOnly) {
      continue;
    }
    const pts = other.points;
    if (!pts || pts.length < 2) {
      continue;
    }
    for (let i = 0; i < pts.length - 1; i++) {
      allEdgeSegments.push({ edgeId: other.id, p1: pts[i], p2: pts[i + 1] });
    }
  }
  return allEdgeSegments;
}

/**
 * Iterates over a map of nodes to classify them as either foreign nodes or lane groups, computing their bounding rectangles.
 *
 * @param nodeByIdMap 
 * @returns An object containing two arrays: 'foreignNodeRects' for non-group, non-edge-label nodes and 'laneGroups' for top-level groups, each entry including the node ID and its RectBounds.
 */
function buildNodeRectsAndLaneGroups(nodeByIdMap: Map<string, Node>): {
  foreignNodeRects: { nodeId: string; rect: RectBounds }[];
  laneGroups: { id: string; rect: RectBounds }[];
} {
  const foreignNodeRects: { nodeId: string; rect: RectBounds }[] = [];
  const laneGroups: { id: string; rect: RectBounds }[] = [];

  for (const n of nodeByIdMap.values()) {
    const isGroup = n.isGroup;
    const parentId = n.parentId;
    if (isGroup && !parentId) {
      const rect = rectOfNodeBounds(n);
      if (rect) {
        laneGroups.push({ id: n.id, rect });
      }
      continue;
    }
    if (isGroup) {
      continue;
    }
    if (n.isEdgeLabel) {
      continue;
    }
    const rect = rectOfNodeBounds(n);
    if (!rect) {
      continue;
    }
    foreignNodeRects.push({ nodeId: n.id, rect });
  }

  return { foreignNodeRects, laneGroups };
}

/**
 * Analyzes a sequence of 2D points to extract horizontal and vertical line segments between consecutive points, excluding diagonal lines and negligible distances based on an internal threshold.
 *
 * @param pts 
 * @returns An array of segment objects containing the index, length, orientation, and midpoint coordinates for each valid segment.
 */
function collectSegments(pts: { x: number; y: number }[]): {
  idx: number;
  length: number;
  orientation: 'horizontal' | 'vertical';
  midX: number;
  midY: number;
}[] {
  const segments: {
    idx: number;
    length: number;
    orientation: 'horizontal' | 'vertical';
    midX: number;
    midY: number;
  }[] = [];

  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const dx = Math.abs(a.x - b.x);
    const dy = Math.abs(a.y - b.y);
    if (dx < EPS && dy < EPS) {
      continue;
    }
    if (dx >= EPS && dy >= EPS) {
      continue;
    }
    segments.push({
      idx: i,
      length: dx + dy,
      orientation: dx >= EPS ? 'horizontal' : 'vertical',
      midX: (a.x + b.x) / 2,
      midY: (a.y + b.y) / 2,
    });
  }

  return segments;
}

/**
 * 
 *
 * @returns unknown
 */
function filterMiddleSegments(
  segments: {
    idx: number;
    length: number;
    orientation: 'horizontal' | 'vertical';
    midX: number;
    midY: number;
  }[]
): {
  idx: number;
  length: number;
  orientation: 'horizontal' | 'vertical';
  midX: number;
  midY: number;
}[] {
  if (segments.length < 3) {
    return segments;
  }
  return segments.filter((s) => s.idx > 0 && s.idx < segments.length - 1);
}

/**
 * Calculates a valid placement for an edge label by evaluating candidate segments against collision constraints and lane boundaries.
 *
 * @param edge 
 * @param labelId 
 * @param pts 
 * @param lw 
 * @param lh 
 * @param labelLongAxis 
 * @param poolBase 
 * @param segments 
 * @param allEdgeSegments 
 * @param foreignNodeRects 
 * @param laneGroups 
 * @param placedLabelRects 
 * @returns An object containing the lane ID and anchor coordinates if a valid placement is found, otherwise undefined.
 */
function findPlacement(
  edge: Edge,
  labelId: string,
  pts: { x: number; y: number }[],
  lw: number,
  lh: number,
  labelLongAxis: 'horizontal' | 'vertical',
  poolBase: {
    idx: number;
    length: number;
    orientation: 'horizontal' | 'vertical';
    midX: number;
    midY: number;
  }[],
  segments: {
    idx: number;
    length: number;
    orientation: 'horizontal' | 'vertical';
    midX: number;
    midY: number;
  }[],
  allEdgeSegments: { edgeId: string; p1: { x: number; y: number }; p2: { x: number; y: number } }[],
  foreignNodeRects: { nodeId: string; rect: RectBounds }[],
  laneGroups: { id: string; rect: RectBounds }[],
  placedLabelRects: { labelId: string; rect: RectBounds }[]
): { laneId: string; anchor: { midX: number; midY: number } } | undefined {
  const tryPool = (
    pool: {
      idx: number;
      length: number;
      orientation: 'horizontal' | 'vertical';
      midX: number;
      midY: number;
    }[]
  ): { laneId: string; anchor: { midX: number; midY: number } } | undefined => {
    const rankedPool = rankSegments(pool, lw, lh, labelLongAxis);
    for (const seg of rankedPool) {
      for (const t of [0.5, 0.25, 0.75, 0.15, 0.85]) {
        const anchor = anchorAtT(seg, pts, t);
        const rect = rectFromCenterSize(anchor.midX, anchor.midY, lw, lh);
        const laneId = findContainingLane(rect, laneGroups);
        if (!laneId) {
          continue;
        }
        if (overlapsPlacedLabel(labelId, rect, placedLabelRects)) {
          continue;
        }
        if (!labelOverlapsAnything(labelId, edge.id, rect, foreignNodeRects, allEdgeSegments)) {
          return { laneId, anchor };
        }
      }
    }
    return undefined;
  };

  const findLaneContainingFallback = (
    pool: {
      idx: number;
      length: number;
      orientation: 'horizontal' | 'vertical';
      midX: number;
      midY: number;
    }[]
  ): { laneId: string; anchor: { midX: number; midY: number } } | undefined => {
    const rankedPool = rankSegments(pool, lw, lh, labelLongAxis);
    for (const seg of rankedPool) {
      const rect = rectFromCenterSize(seg.midX, seg.midY, lw, lh);
      const laneId = findContainingLane(rect, laneGroups);
      if (laneId && !overlapsPlacedLabel(labelId, rect, placedLabelRects)) {
        return { laneId, anchor: { midX: seg.midX, midY: seg.midY } };
      }
    }
    return undefined;
  };

  return (
    tryPool(poolBase) ??
    (poolBase.length < segments.length ? tryPool(segments) : undefined) ??
    findLaneContainingFallback(segments)
  );
}

/**
 * Ranks and sorts an array of segments based on their suitability for label placement, prioritizing segments that fit the label dimensions, match the preferred orientation, and have greater length.
 *
 * @param pool 
 * @param lw 
 * @param lh 
 * @param labelLongAxis 
 * @returns A new array of segment objects sorted by priority: fit capability, orientation match, and descending length.
 */
function rankSegments(
  pool: {
    idx: number;
    length: number;
    orientation: 'horizontal' | 'vertical';
    midX: number;
    midY: number;
  }[],
  lw: number,
  lh: number,
  labelLongAxis: 'horizontal' | 'vertical'
): {
  idx: number;
  length: number;
  orientation: 'horizontal' | 'vertical';
  midX: number;
  midY: number;
}[] {
  return [...pool].sort((a, b) => {
    const aFits = a.length >= (a.orientation === 'horizontal' ? lw : lh) + 2;
    const bFits = b.length >= (b.orientation === 'horizontal' ? lw : lh) + 2;
    if (aFits !== bFits) {
      return aFits ? -1 : 1;
    }
    const aLongAxis = a.orientation === labelLongAxis;
    const bLongAxis = b.orientation === labelLongAxis;
    if (aLongAxis !== bLongAxis) {
      return aLongAxis ? -1 : 1;
    }
    return b.length - a.length;
  });
}

/**
 * Calculates the interpolated coordinates along a segment defined by two consecutive points in the provided array based on a factor t.
 *
 * @param seg 
 * @param pts 
 * @param t 
 * @returns An object containing the interpolated midX and midY coordinates.
 */
function anchorAtT(
  seg: {
    idx: number;
    length: number;
    orientation: 'horizontal' | 'vertical';
    midX: number;
    midY: number;
  },
  pts: { x: number; y: number }[],
  t: number
): { midX: number; midY: number } {
  const a = pts[seg.idx];
  const b = pts[seg.idx + 1];
  return {
    midX: a.x + (b.x - a.x) * t,
    midY: a.y + (b.y - a.y) * t,
  };
}

/**
 * Finds the identifier of the lane group whose bounding rectangle contains the given rectangle.
 *
 * @param rect 
 * @param laneGroups 
 * @returns The string id of the containing lane group, or undefined if no match is found.
 */
function findContainingLane(
  rect: RectBounds,
  laneGroups: { id: string; rect: RectBounds }[]
): string | undefined {
  for (const { id, rect: laneRect } of laneGroups) {
    if (rectContainsRect(laneRect, rect)) {
      return id;
    }
  }
  return undefined;
}

/**
 * Determines whether the provided label's bounding box overlaps with any other already placed label's bounding box.
 *
 * @param labelId 
 * @param rect 
 * @param placedLabelRects 
 * @returns True if the label overlaps with any other placed label; false otherwise.
 */
function overlapsPlacedLabel(
  labelId: string,
  rect: RectBounds,
  placedLabelRects: { labelId: string; rect: RectBounds }[]
): boolean {
  return placedLabelRects.some(
    (placed) => placed.labelId !== labelId && rectsOverlap(rect, placed.rect)
  );
}

/**
 * Checks if the provided label bounding box overlaps with any foreign nodes or edge segments, excluding the label's own node and edge. A 3-pixel buffer is applied to the label rect before checking.
 *
 * @param labelId 
 * @param edgeId 
 * @param rect 
 * @param foreignNodeRects 
 * @param allEdgeSegments 
 * @returns boolean - Returns true if the label overlaps with any other node or edge segment; false otherwise.
 */
function labelOverlapsAnything(
  labelId: string,
  edgeId: string,
  rect: RectBounds,
  foreignNodeRects: { nodeId: string; rect: RectBounds }[],
  allEdgeSegments: { edgeId: string; p1: { x: number; y: number }; p2: { x: number; y: number } }[]
): boolean {
  const buffered = inflateRect(rect, 3);
  for (const { nodeId, rect: nr } of foreignNodeRects) {
    if (nodeId === labelId) {
      continue;
    }
    if (rectsOverlap(buffered, nr)) {
      return true;
    }
  }
  for (const s of allEdgeSegments) {
    if (s.edgeId === edgeId) {
      continue;
    }
    if (segmentBoundsOverlapRect(s.p1, s.p2, buffered)) {
      return true;
    }
  }
  return false;
}

/**
 * Calculates optimal positions for edge labels along polyline segments, ensuring they avoid overlaps with other diagram elements and remain within valid lane boundaries.
 *
 * @param edges Array of edge objects containing polyline points and label references
 * @param nodeByIdMap Map of node IDs to node objects for geometry and lane lookup
 */
function anchorLabelsToPolyline(edges: Edge[], nodeByIdMap: Map<string, Node>): void {
  const allEdgeSegments = buildAllEdgeSegments(edges);
  const { foreignNodeRects, laneGroups } = buildNodeRectsAndLaneGroups(nodeByIdMap);
  const placedLabelRects: { labelId: string; rect: RectBounds }[] = [];

  for (const edge of edges) {
    if (edge.isLayoutOnly) {
      continue;
    }
    const labelId = edge.labelNodeId;
    if (!labelId) {
      continue;
    }
    const labelNode = nodeByIdMap.get(labelId);
    if (!labelNode) {
      continue;
    }
    const pts = edge.points;
    if (!pts || pts.length < 2) {
      continue;
    }
    const lw = labelNode.width ?? 0;
    const lh = labelNode.height ?? 0;
    if (lw <= 0 || lh <= 0) {
      continue;
    }

    const segments = collectSegments(pts);
    if (segments.length === 0) {
      continue;
    }

    const middleSegments = filterMiddleSegments(segments);
    const poolBase = middleSegments.length > 0 ? middleSegments : segments;
    const labelLongAxis = lw >= lh ? 'horizontal' : 'vertical';

    const chosen = findPlacement(
      edge,
      labelId,
      pts,
      lw,
      lh,
      labelLongAxis,
      poolBase,
      segments,
      allEdgeSegments,
      foreignNodeRects,
      laneGroups,
      placedLabelRects
    );

    if (chosen) {
      labelNode.x = chosen.anchor.midX;
      labelNode.y = chosen.anchor.midY;
      labelNode.parentId = chosen.laneId;
      const chosenRect = rectFromCenterSize(chosen.anchor.midX, chosen.anchor.midY, lw, lh);
      const priorIdx = placedLabelRects.findIndex((placed) => placed.labelId === labelId);
      if (priorIdx >= 0) {
        placedLabelRects[priorIdx] = { labelId, rect: chosenRect };
      } else {
        placedLabelRects.push({ labelId, rect: chosenRect });
      }
    }
  }
}
