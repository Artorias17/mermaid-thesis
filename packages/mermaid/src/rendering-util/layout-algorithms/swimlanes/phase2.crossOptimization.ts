import type { Graph, NodeId, EdgeRef } from './helpers.js';
import {
  buildLayerIndex,
  buildPredecessorSuccessorMaps,
  countInversions,
} from './phase0.helpers.js';
import { LAYERING } from './config.js';
import { createTopLaneResolver } from './phase2.options.js';
import { buildMultitreeLayerOrder } from './phase2.multitree.order.js';
// cspell:ignore acyclicity preds

function countCrossingsBetweenAdjacent(upper: NodeId[], lower: NodeId[], edges: EdgeRef[]): number {
  const upperSet = new Set(upper);
  const lowerSet = new Set(lower);
  const li = buildLayerIndex(lower);
  const vs: number[] = [];
  for (const e of edges) {
    if (upperSet.has(e.src) && lowerSet.has(e.dst)) {
      vs.push(li.get(e.dst)!);
    }
  }
  return countInversions(vs);
}

function totalCrossings(
  layers: NodeId[][],
  edges: EdgeRef[],
  rankOf: Record<NodeId, number>
): number {
  const expanded: EdgeRef[] = [];
  for (const e of edges) {
    const ru = rankOf[e.src];
    const rv = rankOf[e.dst];
    if (ru == null || rv == null || ru === rv) {
      continue;
    }
    let upper = e.src;
    let lower = e.dst;
    let rUpper = ru;
    let rLower = rv;
    if (ru > rv) {
      upper = e.dst;
      lower = e.src;
      rUpper = rv;
      rLower = ru;
    }
    for (let L = rUpper; L < rLower; L++) {
      expanded.push({ id: `${e.id}@${L}`, src: upper, dst: lower, ref: e.ref });
    }
  }
  let sum = 0;
  for (let i = 0; i + 1 < layers.length; i++) {
    sum += countCrossingsBetweenAdjacent(layers[i], layers[i + 1], expanded);
  }
  return sum;
}

/**
 * Greedy local search that tries to lift nodes to reduce crossings while
 * preserving acyclicity (rank(v) e= rank(u)+1 for every edge u-\>v).
 */
export        /**
        * Calculates the lower bound rank for a specific node by determining the maximum rank among its predecessors and adding one.
        *
        * @param v 
        * @param preds 
        * @param rankOf 
        * @returns The calculated lower bound rank as a number.
        */
       function calculateLowerBound(
  v: NodeId,
  preds: Map<NodeId, NodeId[]>,
  rankOf: Record<NodeId, number>
): number {
  let lb = 0;
  for (const u of preds.get(v) ?? []) {
    lb = Math.max(lb, (rankOf[u] ?? 0) + 1);
  }
  return lb;
}

/**
 * Attempts to reassign a specific node to a new rank and evaluates if this change reduces the total edge crossings in the graph layout compared to the current best score.
 *
 * @param v 
 * @param lb 
 * @param rankOf 
 * @param g 
 * @param laneOf 
 * @param best 
 * @returns An object containing the updated rank mapping, the new best score if improved, and a boolean indicating whether the move resulted in a layout improvement.
 */
function tryMoveNode(
  v: NodeId,
  lb: number,
  rankOf: Record<NodeId, number>,
  g: Graph,
  laneOf: (node: NodeId) => number,
  best: number
): { newRankOf: Record<NodeId, number>; newBest: number; changed: boolean } {
  const old = rankOf[v] ?? 0;
  const newRankOf = { ...rankOf } as any;
  newRankOf[v] = lb;
  const trialLayers = buildMultitreeLayerOrder(g, newRankOf, laneOf);
  const score = totalCrossings(trialLayers, g.edges, newRankOf);
  if (score < best) {
    return { newRankOf, newBest: score, changed: true };
  }
  return { newRankOf: { ...rankOf } as any, newBest: best, changed: false };
}

/**
 * Sorts the nodes of the provided graph based on their rank values in descending order.
 *
 * @param g 
 * @param rankOf 
 * @returns An array of NodeId sorted by rank in descending order.
 */
function sortNodesByRank(
  g: Graph,
  rankOf: Record<NodeId, number>
): NodeId[] {
  return [...g.nodes].sort((a, b) => (rankOf[b] ?? 0) - (rankOf[a] ?? 0));
}

/**
 * This function optimizes the layering of nodes in a graph to minimize edge crossings by iteratively adjusting node ranks based on predecessor constraints. It returns the improved rank assignment after performing multiple optimization passes.
 *
 * @param g The input graph structure containing nodes and edges
 * @param initialRank The initial mapping of node IDs to their layer ranks
 * @returns Record<NodeId, number>
 */
function optimizeRanksByCrossings(
  g: Graph,
  initialRank: Record<NodeId, number>
): Record<NodeId, number> {
  const rankOf: Record<NodeId, number> = { ...initialRank } as any;
  const { preds } = buildPredecessorSuccessorMaps(g);
  const laneOf = createTopLaneResolver(g);
  let best = totalCrossings(buildMultitreeLayerOrder(g, rankOf, laneOf), g.edges, rankOf);
  const maxPasses = LAYERING.MAX_CROSSING_OPTIMIZATION_PASSES;

  for (let pass = 0; pass < maxPasses; pass++) {
    let changed = false;
    const nodesByRank = sortNodesByRank(g, rankOf);

    for (const v of nodesByRank) {
      const r = rankOf[v] ?? 0;
      if (r === 0) {
        continue;
      }
      const lb = calculateLowerBound(v, preds, rankOf);
      if (lb >= r) {
        continue;
      }
      const result = tryMoveNode(v, lb, rankOf, g, laneOf, best);
      rankOf[v] = result.newRankOf[v];
      best = result.newBest;
      changed = result.changed;
    }

    if (!changed) {
      break;
    }
  }

  return rankOf;
}
