import { createTasbihString } from '../../src/utils/tasbihStringPhysics';

describe('tasbihStringPhysics', () => {
  const makeRestLine = (count = 7) =>
    Array.from({ length: count }, (_, i) => ({ x: i * 50, y: 100 }));

  it('initializes nodes at exact rest positions and starts settled', () => {
    const rest = makeRestLine(5);
    const engine = createTasbihString(rest);

    expect(engine.getNodes()).toHaveLength(5);
    expect(engine.getNodes()[2]).toMatchObject({ x: 100, y: 100, restX: 100, restY: 100 });
    expect(engine.isSettled()).toBe(true);
  });

  it('propagates pull from a grabbed node to neighboring nodes', () => {
    const engine = createTasbihString(makeRestLine(7), {
      kNeighbor: 150,
      kRest: 65,
      damping: 0.88,
    });

    // Grab the center node (index 3) and pull it downward by 60px
    engine.grabNode(3, 150, 160);
    for (let i = 0; i < 6; i += 1) {
      engine.step(0.016);
    }

    const nodes = engine.getNodes();
    expect(nodes[3].y).toBeCloseTo(160, 1);
    // Immediate neighbors should bend downward with the pulled node
    expect(nodes[2].y).toBeGreaterThan(105);
    expect(nodes[4].y).toBeGreaterThan(105);
    expect(engine.isSettled()).toBe(false);
  });

  it('elastically returns and settles back to rest after release', () => {
    const engine = createTasbihString(makeRestLine(7), {
      kNeighbor: 140,
      kRest: 80,
      damping: 0.82,
    });

    engine.grabNode(3, 150, 150);
    for (let i = 0; i < 5; i += 1) {
      engine.step(0.016);
    }
    engine.release();

    for (let i = 0; i < 180; i += 1) {
      engine.step(0.016);
    }

    expect(engine.isSettled(0.25)).toBe(true);
    engine.getNodes().forEach((node) => {
      expect(Math.abs(node.x - node.restX)).toBeLessThan(0.5);
      expect(Math.abs(node.y - node.restY)).toBeLessThan(0.5);
    });
  });

  it('finds the nearest node to a pointer coordinate', () => {
    const engine = createTasbihString(makeRestLine(5));
    expect(engine.findNearestNode(48, 102)).toBe(1);
    expect(engine.findNearestNode(205, 95)).toBe(4);
  });
});
