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
        * Calculates the lower bound rank for a specified node by determining the maximum rank of its predecessors and incrementing it by one.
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
 * Attempts to optimize the rank of a specific node by lowering it to its calculated lower bound. If the resulting layout has fewer crossings than the current best score, the new rank is kept and the improvement is reported; otherwise, the rank is reverted.
 *
 * @param v 
 * @param rankOf 
 * @param g 
 * @param laneOf 
 * @param preds 
 * @param best 
 * @returns An object containing a boolean indicating if the layout was improved and the new best score.
 */
function tryOptimizeNode(
  v: NodeId,
  rankOf: Record<NodeId, number>,
  g: Graph,
  laneOf: (node: NodeId) => number,
  preds: Map<NodeId, NodeId[]>,
  best: number
): { improved: boolean, newBest: number } {
  const r = rankOf[v] ?? 0;
  if (r === 0) {
    return { improved: false, newBest: best };
  }

  const lb = calculateLowerBound(v, preds, rankOf);
  if (lb >= r) {
    return { improved: false, newBest: best };
  }

  const old = r;
  rankOf[v] = lb;
  const trialLayers = buildMultitreeLayerOrder(g, rankOf, laneOf);
  const score = totalCrossings(trialLayers, g.edges, rankOf);

  if (score < best) {
    return { improved: true, newBest: score };
  } else {
    rankOf[v] = old;
    return { improved: false, newBest: best };
  }
}

/**
 * Executes a single optimization pass over the graph nodes sorted by rank, attempting to optimize each node and updating the best score if improvements are found.
 *
 * @param g 
 * @param rankOf 
 * @param laneOf 
 * @param preds 
 * @param best 
 * @returns An object containing a boolean 'changed' indicating if any optimizations were applied, and 'newBest' representing the updated best score.
 */
function runOptimizationPass(
  g: Graph,
  rankOf: Record<NodeId, number>,
  laneOf: (node: NodeId) => number,
  preds: Map<NodeId, NodeId[]>,
  best: number
): { changed: boolean, newBest: number } {
  let changed = false;
  const nodesByRank = [...g.nodes].sort((a, b) => (rankOf[b] ?? 0) - (rankOf[a] ?? 0));

  for (const v of nodesByRank) {
    const result = tryOptimizeNode(v, rankOf, g, laneOf, preds, best);
    if (result.improved) {
      best = result.newBest;
      changed = true;
    }
  }

  return { changed, newBest: best };
}

/**
 * Optimizes node ranks in a graph to minimize edge crossings by iteratively adjusting node positions based on predecessor constraints and crossing scores.
 *
 * @param g The input graph structure containing nodes and edges
 * @param initialRank The initial rank assignment for each node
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
    const result = runOptimizationPass(g, rankOf, laneOf, preds, best);
    best = result.newBest;
    if (!result.changed) {
      break;
    }
  }

  return rankOf;
}
