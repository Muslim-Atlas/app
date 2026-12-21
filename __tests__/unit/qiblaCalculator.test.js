import {
  calculateQiblaBearing,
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
