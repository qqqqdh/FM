'use strict';
// Since 0.2 OVR comes from the fifteen attributes, so forcing a rating means setting them all, not just the base stats.
// setRating sets the four base stats and every attribute to one value, choosing it so G.ovr(p) hits the target
// (or the closest reachable rating). Returns the rating reached.
function setRating(G, p, target) {
  G.detail(p);
  let best = null;
  for (let x = 1; x <= G.MAX_OVR; x++) {
    Object.assign(p, { atk:x, def:x, tech:x, pace:x });
    for (const k of Object.keys(p.attributes)) p.attributes[k] = x;
    const gap = Math.abs(G.ovr(p) - target);
    if (!best || gap < best.gap || gap === best.gap && Math.abs(x - target) < Math.abs(best.x - target)) best = { x, gap };
    if (gap === 0 && x >= target) break;
  }
  Object.assign(p, { atk:best.x, def:best.x, tech:best.x, pace:best.x });
  for (const k of Object.keys(p.attributes)) p.attributes[k] = best.x;
  return G.ovr(p);
}
module.exports = { setRating };
