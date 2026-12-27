/**
 * Coupled spring-mass string physics engine for the Tasbih bead strand.
 * Pure JS (zero React Native dependencies) for deterministic unit testing.
 */

const DEFAULT_OPTIONS = Object.freeze({
  kNeighbor: 140,
  kRest: 65,
  damping: 0.88,
  mass: 1,
  maxDt: 0.032,
});

export function createTasbihString(restPositions, options = {}) {
  const config = { ...DEFAULT_OPTIONS, ...options };
  const nodes = (restPositions || []).map((pos) => ({
    restX: pos.x,
    restY: pos.y,
    x: pos.x,
    y: pos.y,
    vx: 0,
    vy: 0,
    mass: pos.mass ?? config.mass,
  }));

  let grabbedIndex = -1;
  let grabTargetX = 0;
  let grabTargetY = 0;

  function grabNode(index, targetX, targetY) {
    if (index < 0 || index >= nodes.length) return;
    grabbedIndex = index;
    grabTargetX = targetX;
    grabTargetY = targetY;
  }

  function release() {
    grabbedIndex = -1;
  }

  function reset() {
    grabbedIndex = -1;
    for (let i = 0; i < nodes.length; i += 1) {
      const node = nodes[i];
      node.x = node.restX;
      node.y = node.restY;
      node.vx = 0;
      node.vy = 0;
    }
  }

  function setRestPositions(nextPositions) {
    if (!Array.isArray(nextPositions) || nextPositions.length !== nodes.length) return;
    for (let i = 0; i < nodes.length; i += 1) {
      const dx = nextPositions[i].x - nodes[i].restX;
      const dy = nextPositions[i].y - nodes[i].restY;
      nodes[i].restX = nextPositions[i].x;
      nodes[i].restY = nextPositions[i].y;
      nodes[i].x += dx;
      nodes[i].y += dy;
    }
  }

  function step(rawDt = 0.016) {
    const dt = Math.min(Math.max(rawDt, 0.001), config.maxDt);
    const n = nodes.length;
    if (n === 0) return 0;

    const fx = new Float64Array(n);
    const fy = new Float64Array(n);

    for (let i = 0; i < n; i += 1) {
      const node = nodes[i];
      const dispX = node.x - node.restX;
      const dispY = node.y - node.restY;

      // Restoring spring toward default arc position
      fx[i] += -config.kRest * dispX;
      fy[i] += -config.kRest * dispY;

      // Neighbor coupling springs (couple displacements so pulling bends neighbors)
      if (i > 0) {
        const left = nodes[i - 1];
        const leftDispX = left.x - left.restX;
        const leftDispY = left.y - left.restY;
        fx[i] += config.kNeighbor * (leftDispX - dispX);
        fy[i] += config.kNeighbor * (leftDispY - dispY);
      }
      if (i < n - 1) {
        const right = nodes[i + 1];
        const rightDispX = right.x - right.restX;
        const rightDispY = right.y - right.restY;
        fx[i] += config.kNeighbor * (rightDispX - dispX);
        fy[i] += config.kNeighbor * (rightDispY - dispY);
      }
    }

    const dampingFactor = Math.pow(config.damping, dt * 60);
    let maxEnergy = 0;

    for (let i = 0; i < n; i += 1) {
      const node = nodes[i];
      if (i === grabbedIndex) {
        // Grabbed node tracks pointer smoothly and imparts momentum to neighbors
        node.vx = (grabTargetX - node.x) / dt;
        node.vy = (grabTargetY - node.y) / dt;
        node.x = grabTargetX;
        node.y = grabTargetY;
        continue;
      }

      const ax = fx[i] / node.mass;
      const ay = fy[i] / node.mass;
      node.vx = (node.vx + ax * dt) * dampingFactor;
      node.vy = (node.vy + ay * dt) * dampingFactor;
      node.x += node.vx * dt;
      node.y += node.vy * dt;

      const disp = Math.hypot(node.x - node.restX, node.y - node.restY);
      const speed = Math.hypot(node.vx, node.vy);
      const energy = disp + speed * 0.05;
      if (energy > maxEnergy) maxEnergy = energy;
    }

    return maxEnergy;
  }

  function isSettled(epsilon = 0.05) {
    if (grabbedIndex !== -1) return false;
    for (let i = 0; i < nodes.length; i += 1) {
      const node = nodes[i];
      const disp = Math.hypot(node.x - node.restX, node.y - node.restY);
      const speed = Math.hypot(node.vx, node.vy);
      if (disp > epsilon || speed > epsilon * 4) return false;
    }
    return true;
  }

  function findNearestNode(x, y) {
    let bestIndex = -1;
    let bestDistSq = Infinity;
    for (let i = 0; i < nodes.length; i += 1) {
      const dx = nodes[i].x - x;
      const dy = nodes[i].y - y;
      const distSq = dx * dx + dy * dy;
      if (distSq < bestDistSq) {
        bestDistSq = distSq;
        bestIndex = i;
      }
    }
    return bestIndex;
  }

  return {
    grabNode,
    release,
    reset,
    step,
    isSettled,
    setRestPositions,
    findNearestNode,
    getNodes: () => nodes,
    getGrabbedIndex: () => grabbedIndex,
  };
}
