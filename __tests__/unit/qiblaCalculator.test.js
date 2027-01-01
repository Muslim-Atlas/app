import {
  KAABA_LATITUDE,
  KAABA_LONGITUDE,
  calculateDistanceToKaabaKm,
  calculateQiblaBearing,
  computeFacingBeamPolygon,
  computeFacingLinePath,
  computeGeodesicPath,
  getAlignmentStatus,
  getShortestAngleDelta,
} from '../../src/utils/qiblaCalculator';

describe('calculateQiblaBearing', () => {
  it.each([
    ['London', 51.5072, -0.1276, 119],
    ['New York', 40.7128, -74.006, 58.5],
    ['Sydney', -33.8688, 151.2093, 277.5],
    ['the equator', 0, 0, 58.5],
  ])('calculates the Qibla bearing from %s', (_location, latitude, longitude, expectedBearing) => {
    expect(calculateQiblaBearing(latitude, longitude)).toBeCloseTo(expectedBearing, 0);
  });

  it('calculates a stable bearing near Makkah', () => {
    const bearing = calculateQiblaBearing(21.43, 39.82);

    expect(bearing).toBeCloseTo(142.4, 0);
  });

  it('rejects the exact Kaaba and antipode coordinates', () => {
    expect(() => calculateQiblaBearing(21.4225, 39.8262)).toThrow(RangeError);
    expect(() => calculateQiblaBearing(-21.4225, -140.1738)).toThrow(RangeError);
  });

  it.each([
    [91, 0],
    [0, -181],
    [Number.NaN, 0],
    [0, Number.POSITIVE_INFINITY],
  ])('rejects invalid coordinates (%s, %s)', (latitude, longitude) => {
    expect(() => calculateQiblaBearing(latitude, longitude)).toThrow(RangeError);
  });
});

describe('getShortestAngleDelta', () => {
  it.each([
    [350, 10, 20],
    [10, 350, -20],
    [359, 1, 2],
    [1, 359, -2],
    [0, 180, -180],
    [720, 45, 45],
  ])('returns the shortest signed turn from %s° to %s°', (heading, qiblaBearing, expectedDelta) => {
    expect(getShortestAngleDelta(heading, qiblaBearing)).toBe(expectedDelta);
  });

  it('rejects non-finite angles', () => {
    expect(() => getShortestAngleDelta(Number.NaN, 0)).toThrow(RangeError);
    expect(() => getShortestAngleDelta(0, Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });
});

describe('getAlignmentStatus', () => {
  it.each([
    [100, 100, 'aligned'],
    [100, 103, 'aligned'],
    [100, 97, 'aligned'],
    [100, 104, 'right'],
    [100, 96, 'left'],
    [350, 10, 'right'],
    [10, 350, 'left'],
  ])('classifies heading %s° against Qibla bearing %s° as %s', (heading, qiblaBearing, expectedStatus) => {
    expect(getAlignmentStatus(heading, qiblaBearing)).toBe(expectedStatus);
  });

  it('allows a custom alignment tolerance', () => {
    expect(getAlignmentStatus(100, 106, 6)).toBe('aligned');
  });

  it('handles decimal tolerance boundaries without floating-point roundoff errors', () => {
    expect(getAlignmentStatus(0, 0.1, 0.1)).toBe('aligned');
    expect(getAlignmentStatus(0, 0.101, 0.1)).toBe('right');
  });

  it.each([Number.NaN, -1, 181])('rejects invalid alignment tolerance %s', (tolerance) => {
    expect(() => getAlignmentStatus(100, 100, tolerance)).toThrow(RangeError);
  });
});

describe('calculateDistanceToKaabaKm', () => {
  it('returns ~4,782 km from London to Makkah', () => {
    const distance = calculateDistanceToKaabaKm(51.5074, -0.1278);
    expect(distance).toBeGreaterThan(4750);
    expect(distance).toBeLessThan(4820);
  });

  it('returns 0 at the exact Kaaba coordinates', () => {
    expect(calculateDistanceToKaabaKm(KAABA_LATITUDE, KAABA_LONGITUDE)).toBeCloseTo(0, 5);
  });

  it('rejects invalid coordinates', () => {
    expect(() => calculateDistanceToKaabaKm(95, 0)).toThrow(RangeError);
    expect(() => calculateDistanceToKaabaKm(0, 200)).toThrow(RangeError);
  });
});

describe('computeGeodesicPath', () => {
  it('returns segments + 1 GeoJSON [lng, lat] coordinates starting at origin and ending at Kaaba', () => {
    const coords = computeGeodesicPath(51.5074, -0.1278, KAABA_LATITUDE, KAABA_LONGITUDE, 24);
    expect(coords).toHaveLength(25);
    expect(coords[0][0]).toBeCloseTo(-0.1278, 3);
    expect(coords[0][1]).toBeCloseTo(51.5074, 3);
    expect(coords[24][0]).toBeCloseTo(KAABA_LONGITUDE, 3);
    expect(coords[24][1]).toBeCloseTo(KAABA_LATITUDE, 3);
  });

  it('preserves longitude continuity across the International Date Line from Honolulu to Makkah', () => {
    const coords = computeGeodesicPath(21.3099, -157.8581, KAABA_LATITUDE, KAABA_LONGITUDE, 48);
    expect(coords).toHaveLength(49);
    for (let i = 1; i < coords.length; i += 1) {
      const jump = Math.abs(coords[i][0] - coords[i - 1][0]);
      expect(jump).toBeLessThanOrEqual(20);
    }
  });

  it('rejects invalid coordinates', () => {
    expect(() => computeGeodesicPath(95, 0, KAABA_LATITUDE, KAABA_LONGITUDE)).toThrow(RangeError);
  });
});

describe('computeFacingBeamPolygon', () => {
  it('returns a closed GeoJSON Polygon Feature originating at the user location', () => {
    const feature = computeFacingBeamPolygon(51.5074, -0.1278, 118, 1200, 12);
    expect(feature.type).toBe('Feature');
    expect(feature.geometry.type).toBe('Polygon');
    const ring = feature.geometry.coordinates[0];
    expect(ring.length).toBeGreaterThanOrEqual(4);
    expect(ring[0]).toEqual([-0.1278, 51.5074]);
    expect(ring[ring.length - 1]).toEqual([-0.1278, 51.5074]);
  });

  it('handles International Date Line crossings without large longitude jumps', () => {
    const feature = computeFacingBeamPolygon(-18.1248, 178.4501, 90, 2400, 12);
    const ring = feature.geometry.coordinates[0];
    for (let i = 1; i < ring.length; i += 1) {
      const jump = Math.abs(ring[i][0] - ring[i - 1][0]);
      expect(jump).toBeLessThan(40);
    }
  });

  it('rejects non-finite heading', () => {
    expect(() => computeFacingBeamPolygon(51.5074, -0.1278, Number.NaN)).toThrow(RangeError);
  });
});

describe('computeFacingLinePath', () => {
  it('returns segments + 1 coordinates starting at user origin along heading', () => {
    const coords = computeFacingLinePath(51.5074, -0.1278, 90, 1000, 12);
    expect(coords).toHaveLength(13);
    expect(coords[0]).toEqual([-0.1278, 51.5074]);
    expect(coords[12][0]).toBeGreaterThan(-0.1278);
  });

  it('preserves longitude continuity across the International Date Line from Fiji', () => {
    const coords = computeFacingLinePath(-18.1248, 178.4501, 90, 2400, 24);
    expect(coords).toHaveLength(25);
    for (let i = 1; i < coords.length; i += 1) {
      const jump = Math.abs(coords[i][0] - coords[i - 1][0]);
      expect(jump).toBeLessThan(20);
    }
  });

  it('rejects non-finite heading', () => {
    expect(() => computeFacingLinePath(51.5074, -0.1278, Number.NaN)).toThrow(RangeError);
  });
});
