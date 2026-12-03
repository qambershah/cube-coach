import { at } from "../core/util.js";

/**
 * Assign every item to one of `k` groups so that each group gets exactly `capacity` items, at minimum
 * total cost (a transportation problem). `cost[i][g]` is the cost of putting item i in group g.
 * Successive shortest augmenting paths over the k groups: each new item either takes a free spot or
 * pushes a chain of already-placed items one group along. Cheap for k = 6 (a few ms even for 7x7).
 */
export function assignCapacity(
  cost: readonly (readonly number[])[],
  k: number,
  capacity: number,
): number[] {
  const items = cost.length;
  if (items !== k * capacity) throw new RangeError("items must exactly fill the groups");
  const group = new Array<number>(items).fill(-1);
  const members: number[][] = Array.from({ length: k }, () => []);

  for (let i = 0; i < items; i++) {
    // best[u][v] = cheapest way to move one placed item from group u to group v, and which item
    const best: { cost: number; item: number }[][] = Array.from({ length: k }, () =>
      Array.from({ length: k }, () => ({ cost: Number.POSITIVE_INFINITY, item: -1 })),
    );
    for (let u = 0; u < k; u++)
      for (const j of at(members, u))
        for (let v = 0; v < k; v++) {
          if (v === u) continue;
          const d = at(at(cost, j), v) - at(at(cost, j), u);
          const slot = at(at(best, u), v);
          if (d < slot.cost) {
            slot.cost = d;
            slot.item = j;
          }
        }
    // Bellman-Ford over the k groups (edges may be negative; there are no negative cycles).
    const dist = Array.from({ length: k }, (_, g) => at(at(cost, i), g));
    const pred = new Array<number>(k).fill(-1); // group we came from (-1: item i enters here)
    for (let round = 0; round < k; round++) {
      let changed = false;
      for (let u = 0; u < k; u++)
        for (let v = 0; v < k; v++) {
          if (u === v) continue;
          const e = at(at(best, u), v);
          if (e.item >= 0 && at(dist, u) + e.cost < at(dist, v) - 1e-12) {
            dist[v] = at(dist, u) + e.cost;
            pred[v] = u;
            changed = true;
          }
        }
      if (!changed) break;
    }
    let target = -1;
    for (let g = 0; g < k; g++)
      if (at(members, g).length < capacity && (target < 0 || at(dist, g) < at(dist, target)))
        target = g;
    // Walk the path back from the free group, moving one item along each step.
    let v = target;
    while (at(pred, v) >= 0) {
      const u = at(pred, v);
      const j = at(at(best, u), v).item;
      members[u] = at(members, u).filter((x) => x !== j);
      at(members, v).push(j);
      group[j] = v;
      v = u;
    }
    at(members, v).push(i);
    group[i] = v;
  }
  return group;
}
