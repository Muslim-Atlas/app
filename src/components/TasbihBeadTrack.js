import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Dimensions,
  Image,
  PanResponder,
  StyleSheet,
  View,
} from 'react-native';
import { createTasbihString } from '../utils/tasbihStringPhysics';
import {
  startHoldRumble,
  stopHoldRumble,
  triggerMagneticRelease,
} from '../utils/tasbihHaptics';

const SCREEN_WIDTH = Dimensions.get('window').width || 390;
const STAGE_HEIGHT_HORIZONTAL = 248;
const SWIPE_THRESHOLD = 18;
const SWIPE_VELOCITY_THRESHOLD = 0.4;
const TAP_SLOP = 10;

// Unified physical pixel spacing between adjacent beads across orientations.
const BEAD_SPACING_PX = 78;
// Extra slots beyond 0 and 1 ensure beads continuously enter/exit off-screen.
const BEAD_SLOT_INDICES = Object.freeze([-4, -3, -2, -1, 0, 1, 2, 3, 4]);
const CASCADE_STAGE1_END = 0.55;
const CASCADE_STAGE1_CENTER_OFFSET = 0.85;
const CASCADE_STAGGER_PER_SLOT = 0.06;
const CORD_COLORS = ['#8C7A63', '#B5A186', '#6E5F4C'];
const CORD_POSITIONS = [0, 0.5, 1];
const SHADOW_COLORS = [
  'rgba(17, 19, 21, 0.22)',
  'rgba(17, 19, 21, 0.06)',
  'rgba(17, 19, 21, 0)',
];
const SHADOW_POSITIONS = [0, 0.65, 1];
const FOCAL_GLOW_LIGHT = [
  'rgba(14, 107, 78, 0.34)',
  'rgba(217, 178, 102, 0.22)',
  'rgba(217, 178, 102, 0)',
];
const FOCAL_GLOW_DARK = [
  'rgba(85, 191, 131, 0.44)',
  'rgba(85, 191, 131, 0.16)',
  'rgba(85, 191, 131, 0)',
];
const FOCAL_GLOW_POSITIONS = [0, 0.55, 1];

function easeInOutQuad(t) {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

function easeOutBack(t) {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

function getRingRelativeSlot(ringPos, currentCount, ringSize) {
  let relSlot = ((ringPos - currentCount) % ringSize + ringSize) % ringSize;
  if (relSlot > ringSize / 2) relSlot -= ringSize;
  return relSlot;
}

/**
 * Two-stage realistic tasbih cascade offset (in slot units) for a given slot
 * and continuous cascadeProgress in [-1, 1].
 *
 * Stage 1 (p in 0.0 -> 0.55): ONLY the center bead (slot === 0) moves up to
 * 0.85 slots until it touches the neighbor. All other beads/dividers/tassel
 * stay completely stationary.
 *
 * Stage 2 (p in 0.55 -> 1.0): Center bead finishes 0.85 -> 1.0 while pushed-side
 * and trailing-side beads ripple forward 0.0 -> 1.0 with a slight per-slot stagger.
 */
export function getSlotOffset(slot, cascadeProgress) {
  if (!cascadeProgress) return 0;
  const dir = cascadeProgress >= 0 ? 1 : -1;
  const p = Math.min(1, Math.abs(cascadeProgress));
  if (p <= 0) return 0;

  if (p <= CASCADE_STAGE1_END) {
    if (slot === 0) {
      const stage1T = easeInOutQuad(p / CASCADE_STAGE1_END);
      return dir * stage1T * CASCADE_STAGE1_CENTER_OFFSET;
    }
    return 0;
  }

  const qRaw = (p - CASCADE_STAGE1_END) / (1 - CASCADE_STAGE1_END);
  if (slot === 0) {
    const q = easeOutCubic(qRaw);
    return dir * (CASCADE_STAGE1_CENTER_OFFSET + q * (1 - CASCADE_STAGE1_CENTER_OFFSET));
  }

  const dist = Math.abs(slot);
  const delay = Math.min(0.4, Math.max(0, (dist - 1) * CASCADE_STAGGER_PER_SLOT));
  const staggeredRaw = Math.max(0, Math.min(1, (qRaw - delay) / (1 - delay)));
  const isPushedSide = slot * dir > 0;
  const q = isPushedSide ? easeOutBack(staggeredRaw) : easeOutCubic(staggeredRaw);
  return dir * q;
}

export const MATERIAL_SPRITES = Object.freeze({
  olive: require('../../assets/tasbih-sprites/olive.png'),
  amber: require('../../assets/tasbih-sprites/amber.png'),
  obsidian: require('../../assets/tasbih-sprites/obsidian.png'),
  pearl: require('../../assets/tasbih-sprites/pearl.png'),
  lapis: require('../../assets/tasbih-sprites/lapis.png'),
});

// Backwards-compatible alias for any callers still referencing MATERIAL_TEXTURES
export const MATERIAL_TEXTURES = MATERIAL_SPRITES;

const DIVIDER_SPRITE = require('../../assets/tasbih-sprites/divider.png');
const TASSEL_SPRITE = require('../../assets/tasbih-sprites/tassel.png');

export const MATERIAL_PALETTES = Object.freeze({
  olive: {
    label: 'Olive',
    colors: ['#E6C99E', '#B0814B', '#76512B', '#3E2712'],
    positions: [0, 0.28, 0.68, 1],
    swatchColors: ['#E6C99E', '#B0814B', '#76512B'],
    textColor: '#FAF9F6',
  },
  amber: {
    label: 'Amber',
    colors: ['#FFF2C2', '#F59E0B', '#B45309', '#78350F', '#451A03'],
    positions: [0, 0.24, 0.62, 0.88, 1],
    swatchColors: ['#FFF2C2', '#F59E0B', '#B45309'],
    textColor: '#FAF9F6',
  },
  obsidian: {
    label: 'Obsidian',
    colors: ['#5B6168', '#2B2F34', '#17191C', '#0B0C0E'],
    positions: [0, 0.32, 0.72, 1],
    swatchColors: ['#5B6168', '#2B2F34', '#17191C'],
    textColor: '#FAF9F6',
  },
  pearl: {
    label: 'Pearl',
    colors: ['#FFFFFF', '#F2EFE9', '#D3DCD6', '#8B948D'],
    positions: [0, 0.35, 0.68, 1],
    swatchColors: ['#FFFFFF', '#F2EFE9', '#D3DCD6'],
    textColor: '#3E4A41',
  },
  lapis: {
    label: 'Lapis',
    colors: ['#93B4E8', '#2B529A', '#173266', '#0B1936'],
    positions: [0, 0.28, 0.68, 1],
    swatchColors: ['#93B4E8', '#2B529A', '#173266'],
    textColor: '#FAF9F6',
  },
});

function loadSkia() {
  if (typeof process !== 'undefined' && process.env && process.env.JEST_WORKER_ID) {
    return null;
  }
  try {
    const skia = require('@shopify/react-native-skia');
    if (
      skia &&
      skia.Skia &&
      skia.Canvas &&
      skia.Group &&
      skia.Path &&
      skia.Circle &&
      skia.Image &&
      skia.RadialGradient &&
      skia.LinearGradient &&
      skia.DashPathEffect &&
      skia.useImage &&
      skia.vec
    ) {
      return skia;
    }
    return null;
  } catch {
    return null;
  }
}

const SkiaModule = loadSkia();

function evalQuadBezier(p0, p1, p2, t) {
  const mt = 1 - t;
  const x = mt * mt * p0.x + 2 * mt * t * p1.x + t * t * p2.x;
  const y = mt * mt * p0.y + 2 * mt * t * p1.y + t * t * p2.y;
  const dx = 2 * mt * (p1.x - p0.x) + 2 * t * (p2.x - p1.x);
  const dy = 2 * mt * (p1.y - p0.y) + 2 * t * (p2.y - p1.y);
  const angle = Math.atan2(dy, dx);
  return { x, y, angle };
}

function getBeadRadius(t, focalR = 40) {
  const distFromCenter = Math.abs(t - 0.5);
  const factor = Math.max(0.46, 1 - distFromCenter * 1.4);
  return focalR * factor;
}

function getCurveEndpoints(width, height, isVertical) {
  if (isVertical) {
    const midX = width * 0.74;
    const bulgeX = midX + Math.min(44, width * 0.11);
    return {
      p0: { x: midX - 18, y: -36 },
      p1: { x: bulgeX, y: height / 2 },
      p2: { x: midX - 18, y: height + 36 },
    };
  }
  const centerY = height * 0.56;
  const arcRise = 64;
  return {
    p0: { x: -48, y: centerY + arcRise },
    p1: { x: width / 2, y: centerY - arcRise },
    p2: { x: width + 48, y: centerY + arcRise },
  };
}

function buildCordSkiaPath(Skia, nodes) {
  const path = Skia.Path.Make();
  if (!nodes || nodes.length < 2) return path;
  path.moveTo(nodes[0].x, nodes[0].y);
  for (let i = 1; i < nodes.length - 1; i += 1) {
    const midX = (nodes[i].x + nodes[i + 1].x) / 2;
    const midY = (nodes[i].y + nodes[i + 1].y) / 2;
    path.quadTo(nodes[i].x, nodes[i].y, midX, midY);
  }
  const last = nodes[nodes.length - 1];
  path.lineTo(last.x, last.y);
  return path;
}

function evalPolylineAt(nodes, t) {
  const count = nodes ? nodes.length : 0;
  if (count === 0) return { x: 0, y: 0, angle: 0 };
  if (count === 1) return { x: nodes[0].x, y: nodes[0].y, angle: 0 };
  const scaled = t * (count - 1);
  let idx;
  if (scaled <= 0) {
    idx = 0;
  } else if (scaled >= count - 1) {
    idx = count - 2;
  } else {
    idx = Math.floor(scaled);
  }
  const frac = scaled - idx;
  const a = nodes[idx];
  const b = nodes[idx + 1];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return {
    x: a.x + dx * frac,
    y: a.y + dy * frac,
    angle: Math.atan2(dy, dx),
  };
}

function useSkiaSprite(source) {
  if (!SkiaModule) return null;
  // eslint-disable-next-line react-hooks/rules-of-hooks
  return SkiaModule.useImage(source);
}

const PHYSICS_NODE_COUNT = 11;

const DIVIDER_CLEARANCE_SLOTS = 0.18;

function getDividerClearanceOffset(slot, ringMarkers) {
  let offset = 0;
  for (let i = 0; i < ringMarkers.length; i += 1) {
    const marker = ringMarkers[i];
    if (Math.abs(slot - marker.relSlot) <= 1.6) {
      offset += slot > marker.relSlot ? DIVIDER_CLEARANCE_SLOTS : -DIVIDER_CLEARANCE_SLOTS;
    }
  }
  return offset;
}

function TasbihBeadTrack({
  count = 0,
  target = 33,
  material = 'olive',
  orientation = 'horizontal',
  onAdvance,
  onDecrement,
  onDirectionLock,
  incrementDirection = null,
  isDark = false,
  isAtLimit = false,
  hapticsEnabled = true,
}) {
  const isVertical = orientation === 'vertical';
  const [stageSize, setStageSize] = useState({ width: SCREEN_WIDTH, height: STAGE_HEIGHT_HORIZONTAL });

  // Two-stage cascade progress in [-1, 1]
  // Stage 1 (0 -> 0.55): solo center bead push
  // Stage 2 (0.55 -> 1.0): bump & chain cascade
  const [cascadeProgress, setCascadeProgress] = useState(0);
  const cascadeRafRef = useRef(null);
  const cascadeValueRef = useRef(0);
  const pendingAdvanceRef = useRef(0);
  const collisionFiredRef = useRef(false);

  // Coupled string physics engine
  const [physicsTick, setPhysicsTick] = useState(0);
  const physicsRafRef = useRef(null);
  const lastFrameTimeRef = useRef(0);

  const onAdvanceRef = useRef(onAdvance);
  onAdvanceRef.current = onAdvance;
  const onDecrementRef = useRef(onDecrement);
  onDecrementRef.current = onDecrement;
  const onDirectionLockRef = useRef(onDirectionLock);
  onDirectionLockRef.current = onDirectionLock;
  const incrementDirectionRef = useRef(incrementDirection);
  incrementDirectionRef.current = incrementDirection;
  const isVerticalRef = useRef(isVertical);
  isVerticalRef.current = isVertical;
  const isAtLimitRef = useRef(isAtLimit);
  isAtLimitRef.current = isAtLimit;
  const countRef = useRef(count);
  countRef.current = count;
  const targetRef = useRef(target);
  targetRef.current = target;
  const hapticsEnabledRef = useRef(hapticsEnabled);
  hapticsEnabledRef.current = hapticsEnabled;

  const width = stageSize.width;
  const height = stageSize.height;

  const curve = useMemo(
    () => getCurveEndpoints(width, height, isVertical),
    [width, height, isVertical]
  );
  const curveRef = useRef(curve);
  curveRef.current = curve;

  const restNodes = useMemo(() => {
    const arr = [];
    for (let i = 0; i < PHYSICS_NODE_COUNT; i += 1) {
      const t = i / (PHYSICS_NODE_COUNT - 1);
      const pt = evalQuadBezier(curve.p0, curve.p1, curve.p2, t);
      arr.push({ x: pt.x, y: pt.y });
    }
    return arr;
  }, [curve]);

  const slotStepT = useMemo(() => {
    let arcLength = 0;
    for (let i = 1; i < restNodes.length; i += 1) {
      arcLength += Math.hypot(
        restNodes[i].x - restNodes[i - 1].x,
        restNodes[i].y - restNodes[i - 1].y
      );
    }
    return arcLength > 0 ? BEAD_SPACING_PX / arcLength : 0.145;
  }, [restNodes]);

  const physicsRef = useRef(null);
  if (!physicsRef.current) {
    physicsRef.current = createTasbihString(restNodes, {
      kNeighbor: 150,
      kRest: 68,
      damping: 0.87,
    });
  }

  useEffect(() => {
    physicsRef.current?.setRestPositions(restNodes);
    physicsRef.current?.reset();
    setPhysicsTick((t) => t + 1);
  }, [restNodes]);

  const startPhysicsLoop = useCallback(() => {
    if (physicsRafRef.current) return;
    lastFrameTimeRef.current = Date.now();
    const tick = () => {
      const now = Date.now();
      const dt = (now - lastFrameTimeRef.current) / 1000;
      lastFrameTimeRef.current = now;
      const engine = physicsRef.current;
      if (!engine) {
        physicsRafRef.current = null;
        return;
      }
      engine.step(dt);
      setPhysicsTick((t) => t + 1);
      if (engine.isSettled(0.15)) {
        engine.reset();
        setPhysicsTick((t) => t + 1);
        physicsRafRef.current = null;
        return;
      }
      physicsRafRef.current = requestAnimationFrame(tick);
    };
    physicsRafRef.current = requestAnimationFrame(tick);
  }, []);

  const fireCollisionImpulse = useCallback((dir) => {
    const isMilestone = targetRef.current !== null && countRef.current + 1 === targetRef.current;
    triggerMagneticRelease(isMilestone, hapticsEnabledRef.current);

    const engine = physicsRef.current;
    if (!engine) return;
    const nodes = engine.getNodes();
    const centerIdx = Math.floor(PHYSICS_NODE_COUNT / 2);
    const hitIdx = Math.max(1, Math.min(PHYSICS_NODE_COUNT - 2, centerIdx + (dir >= 0 ? 1 : -1)));
    const hitNode = nodes[hitIdx];
    const nextNode = nodes[Math.min(PHYSICS_NODE_COUNT - 1, hitIdx + 1)];
    const prevNode = nodes[Math.max(0, hitIdx - 1)];
    if (!hitNode || !nextNode || !prevNode) return;

    const tx = nextNode.restX - prevNode.restX;
    const ty = nextNode.restY - prevNode.restY;
    const tLen = Math.hypot(tx, ty) || 1;
    const ux = tx / tLen;
    const uy = ty / tLen;
    const nx = -uy;
    const ny = ux;

    const tangentKick = dir * 10;
    const perpKnock = 6;
    engine.grabNode(
      hitIdx,
      hitNode.restX + ux * tangentKick + nx * perpKnock,
      hitNode.restY + uy * tangentKick + ny * perpKnock
    );
    engine.step(0.016);
    engine.release();
    startPhysicsLoop();
  }, [startPhysicsLoop]);

  const animateCascadeToAdvance = useCallback((direction = 1, startMagnitude = null) => {
    if (cascadeRafRef.current) {
      cancelAnimationFrame(cascadeRafRef.current);
      cascadeRafRef.current = null;
      if (pendingAdvanceRef.current !== 0) {
        const pendingDir = pendingAdvanceRef.current;
        pendingAdvanceRef.current = 0;
        if (pendingDir > 0) {
          onAdvanceRef.current?.();
        } else {
          onDecrementRef.current?.();
        }
      }
    }
    const dir = direction >= 0 ? 1 : -1;
    let deltaCount = 1;
    if (incrementDirectionRef.current === null) {
      incrementDirectionRef.current = dir;
      onDirectionLockRef.current?.(dir);
      deltaCount = 1;
    } else {
      deltaCount = dir === incrementDirectionRef.current ? 1 : -1;
    }
    const current = cascadeValueRef.current;
    const startP = startMagnitude !== null
      ? Math.max(0, Math.min(1, startMagnitude))
      : (current * dir > 0 ? Math.min(1, Math.abs(current)) : 0);
    const remaining = 1 - startP;
    const duration = Math.max(120, Math.round(230 * remaining));
    const startTime = Date.now();
    pendingAdvanceRef.current = deltaCount;
    collisionFiredRef.current = false;

    const tick = () => {
      const elapsed = Date.now() - startTime;
      const frac = Math.min(1, elapsed / duration);
      const nextP = startP + remaining * frac;
      if (nextP >= CASCADE_STAGE1_END && !collisionFiredRef.current) {
        collisionFiredRef.current = true;
        fireCollisionImpulse(dir);
      }
      const nextVal = dir * nextP;
      cascadeValueRef.current = nextVal;
      setCascadeProgress(nextVal);
      if (frac < 1) {
        cascadeRafRef.current = requestAnimationFrame(tick);
      } else {
        cascadeRafRef.current = null;
        if (pendingAdvanceRef.current !== 0) {
          const pendingDir = pendingAdvanceRef.current;
          pendingAdvanceRef.current = 0;
          if (pendingDir > 0) {
            onAdvanceRef.current?.();
          } else {
            onDecrementRef.current?.();
          }
        }
        cascadeValueRef.current = 0;
        setCascadeProgress(0);
      }
    };
    cascadeRafRef.current = requestAnimationFrame(tick);
  }, [fireCollisionImpulse]);

  const flushPendingAdvance = useCallback(() => {
    if (cascadeRafRef.current) {
      cancelAnimationFrame(cascadeRafRef.current);
      cascadeRafRef.current = null;
    }
    if (pendingAdvanceRef.current !== 0) {
      const pendingDir = pendingAdvanceRef.current;
      pendingAdvanceRef.current = 0;
      if (pendingDir > 0) {
        onAdvanceRef.current?.();
      } else {
        onDecrementRef.current?.();
      }
      cascadeValueRef.current = 0;
      setCascadeProgress(0);
    }
  }, []);

  const animateSpringBack = useCallback(() => {
    flushPendingAdvance();
    const startVal = cascadeValueRef.current;
    if (Math.abs(startVal) < 0.005) {
      cascadeValueRef.current = 0;
      setCascadeProgress(0);
      return;
    }
    const duration = 180;
    const startTime = Date.now();
    const tick = () => {
      const elapsed = Date.now() - startTime;
      const frac = Math.min(1, elapsed / duration);
      const eased = easeOutCubic(frac);
      const nextVal = startVal * (1 - eased);
      cascadeValueRef.current = nextVal;
      setCascadeProgress(nextVal);
      if (frac < 1) {
        cascadeRafRef.current = requestAnimationFrame(tick);
      } else {
        cascadeValueRef.current = 0;
        setCascadeProgress(0);
        cascadeRafRef.current = null;
      }
    };
    cascadeRafRef.current = requestAnimationFrame(tick);
  }, [flushPendingAdvance]);

  useEffect(() => () => {
    stopHoldRumble();
    if (physicsRafRef.current) cancelAnimationFrame(physicsRafRef.current);
    if (cascadeRafRef.current) cancelAnimationFrame(cascadeRafRef.current);
  }, []);

  const triggerAdvance = useCallback((direction = 1) => {
    const dir = direction >= 0 ? 1 : -1;
    const locked = incrementDirectionRef.current;
    const isForward = locked === null ? true : dir === locked;
    const blockedForward = isForward && isAtLimitRef.current;
    const blockedBackward = !isForward && countRef.current <= 0;
    if (blockedForward || blockedBackward) {
      animateSpringBack();
      // Gentle elastic tug when at target limit or zero
      const centerIdx = Math.floor(PHYSICS_NODE_COUNT / 2);
      const engine = physicsRef.current;
      if (engine) {
        const node = engine.getNodes()[centerIdx];
        if (node) {
          const offset = direction >= 0 ? 12 : -12;
          engine.grabNode(
            centerIdx,
            node.restX + (isVerticalRef.current ? 0 : offset),
            node.restY + (isVerticalRef.current ? offset : 0)
          );
          engine.step(0.016);
          engine.release();
          startPhysicsLoop();
        }
      }
      return;
    }
    animateCascadeToAdvance(direction);
  }, [animateCascadeToAdvance, animateSpringBack, startPhysicsLoop]);

  const touchModeRef = useRef('none'); // 'center' | 'string'
  const grabbedNodeRef = useRef(-1);

  const panResponder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (evt) => {
      flushPendingAdvance();
      const { locationX, locationY } = evt.nativeEvent;

      const centerPt = evalQuadBezier(
        curveRef.current.p0,
        curveRef.current.p1,
        curveRef.current.p2,
        0.5
      );
      const distToCenter = Math.hypot(locationX - centerPt.x, locationY - centerPt.y);

      if (distToCenter <= 64) {
        touchModeRef.current = 'center';
        grabbedNodeRef.current = -1;
        startHoldRumble(hapticsEnabledRef.current);
      } else {
        touchModeRef.current = 'string';
        const engine = physicsRef.current;
        if (engine) {
          const nearest = engine.findNearestNode(locationX, locationY);
          // Clamp away from extreme fixed endpoints so arc remains anchored off-screen
          const safeIndex = Math.max(1, Math.min(PHYSICS_NODE_COUNT - 2, nearest));
          grabbedNodeRef.current = safeIndex;
          engine.grabNode(safeIndex, locationX, locationY);
          startPhysicsLoop();
        }
      }
    },
    onPanResponderMove: (evt, gestureState) => {
      if (touchModeRef.current === 'string') {
        const engine = physicsRef.current;
        const idx = grabbedNodeRef.current;
        if (engine && idx >= 0) {
          const { locationX, locationY } = evt.nativeEvent;
          engine.grabNode(idx, locationX, locationY);
          startPhysicsLoop();
        }
      } else if (touchModeRef.current === 'center' && !isAtLimitRef.current) {
        const delta = isVerticalRef.current ? gestureState.dy : gestureState.dx;
        const clamped = Math.max(-CASCADE_STAGE1_END, Math.min(CASCADE_STAGE1_END, delta / 75));
        cascadeValueRef.current = clamped;
        setCascadeProgress(clamped);
      }
    },
    onPanResponderRelease: (_, gestureState) => {
      stopHoldRumble();
      const dist = Math.hypot(gestureState.dx, gestureState.dy);
      if (touchModeRef.current === 'center') {
        const delta = isVerticalRef.current ? gestureState.dy : gestureState.dx;
        const velocity = isVerticalRef.current ? gestureState.vy : gestureState.vx;
        if (dist <= TAP_SLOP) {
          // Swipe-only counting: taps must not advance the counter
          animateSpringBack();
        } else if (Math.abs(delta) >= SWIPE_THRESHOLD || Math.abs(velocity) >= SWIPE_VELOCITY_THRESHOLD) {
          triggerAdvance(delta >= 0 ? 1 : -1);
        } else {
          animateSpringBack();
        }
      } else if (touchModeRef.current === 'string') {
        // Physics-only pulls on the outer strand/beads must NEVER count
        physicsRef.current?.release();
        startPhysicsLoop();
      }
      touchModeRef.current = 'none';
      grabbedNodeRef.current = -1;
    },
    onPanResponderTerminate: () => {
      stopHoldRumble();
      if (touchModeRef.current === 'string') {
        physicsRef.current?.release();
        startPhysicsLoop();
      }
      animateSpringBack();
      touchModeRef.current = 'none';
      grabbedNodeRef.current = -1;
    },
  }), [animateSpringBack, flushPendingAdvance, startPhysicsLoop, triggerAdvance]);

  const handleStageLayout = useCallback((event) => {
    const { width: nextW, height: nextH } = event.nativeEvent.layout;
    if (nextW > 0 && nextH > 0) {
      setStageSize((prev) =>
        prev.width === nextW && prev.height === nextH ? prev : { width: nextW, height: nextH }
      );
    }
  }, []);

  const beadSprite = useSkiaSprite(MATERIAL_SPRITES[material] || MATERIAL_SPRITES.olive);
  const dividerSprite = useSkiaSprite(DIVIDER_SPRITE);
  const tasselSprite = useSkiaSprite(TASSEL_SPRITE);

  const physicsNodes = physicsRef.current?.getNodes() || restNodes;

  // Memoize Skia cord path so stationary counting frames avoid re-allocating C++ paths
  const cordPath = useMemo(() => {
    if (!SkiaModule) return null;
    void physicsTick;
    return buildCordSkiaPath(SkiaModule.Skia, physicsNodes);
  }, [physicsNodes, physicsTick]);

  const ringSize = Math.max(12, target || 33);
  const ringMarkers = useMemo(() => {
    const markers = [
      { id: 'imam', ringPos: 0.5, hasTassel: true },
      { id: 'div1', ringPos: Math.round(ringSize / 3) + 0.5, hasTassel: false },
      { id: 'div2', ringPos: Math.round((2 * ringSize) / 3) + 0.5, hasTassel: false },
    ];
    return markers
      .map((m) => ({
        ...m,
        relSlot: getRingRelativeSlot(m.ringPos, count, ringSize),
      }))
      .filter((m) => m.relSlot >= -4.5 && m.relSlot <= 4.5);
  }, [count, ringSize]);

  const imamMarker = ringMarkers.find((m) => m.hasTassel) || null;
  const imamT = imamMarker
    ? 0.5 + (imamMarker.relSlot + getSlotOffset(imamMarker.relSlot, cascadeProgress)) * slotStepT
    : null;
  const imamPt = imamT !== null && imamT >= -0.2 && imamT <= 1.2
    ? evalPolylineAt(physicsNodes, imamT)
    : null;

  const renderSkiaStrand = () => {
    const {
      Canvas,
      Group,
      Path,
      Circle,
      Image: SkiaImage,
      RadialGradient,
      LinearGradient: SkiaLinearGradient,
      DashPathEffect,
      vec,
    } = SkiaModule;

    const focalGlowColors = isDark ? FOCAL_GLOW_DARK : FOCAL_GLOW_LIGHT;
    const focalRingOpacity = Math.max(0, 1 - Math.abs(cascadeProgress) / 0.1);

    return (
      <Canvas
        style={{ position: 'absolute', top: 0, left: 0, width, height }}
        pointerEvents="none"
      >
        {/* Continuous braided cord spanning edge-to-edge */}
        <Path
          path={cordPath}
          style="stroke"
          strokeWidth={4.5}
          strokeCap="round"
        >
          <SkiaLinearGradient
            start={vec(curve.p0.x, curve.p0.y)}
            end={vec(curve.p2.x, curve.p2.y)}
            colors={CORD_COLORS}
            positions={CORD_POSITIONS}
          />
        </Path>
        <Path
          path={cordPath}
          style="stroke"
          strokeWidth={4.5}
          color="rgba(62, 39, 18, 0.25)"
        >
          <DashPathEffect intervals={[3, 4]} />
        </Path>

        {/* Handcrafted woven silk & antique brass tassel hanging from the Imam divider */}
        {tasselSprite && imamPt && (
          <Group
            origin={vec(imamPt.x, imamPt.y)}
            transform={[{ rotate: isVertical ? Math.PI / 2 : 0 }]}
          >
            <SkiaImage
              image={tasselSprite}
              x={imamPt.x - 20}
              y={imamPt.y - 2}
              width={40}
              height={64}
              fit="contain"
            />
          </Group>
        )}

        {/* Carved antique hammered brass divider beads placed persistently on the bead ring */}
        {dividerSprite && ringMarkers.map((marker) => {
          const t = 0.5 + (marker.relSlot + getSlotOffset(marker.relSlot, cascadeProgress)) * slotStepT;
          if (t < -0.15 || t > 1.15) return null;
          const pt = evalPolylineAt(physicsNodes, t);
          const cx = pt.x;
          const cy = pt.y;
          const divW = 24;
          const divH = 29;
          return (
            <Group
              key={`div-${marker.id}`}
              origin={vec(cx, cy)}
              transform={[{ rotate: pt.angle }]}
            >
              <SkiaImage
                image={dividerSprite}
                x={cx - divW / 2}
                y={cy - divH / 2}
                width={divW}
                height={divH}
                fit="contain"
              />
            </Group>
          );
        })}

        {/* 60fps real studio-photographed bead sprites with fast radial shadows */}
        {BEAD_SLOT_INDICES.map((slot) => {
          const clearance = getDividerClearanceOffset(slot, ringMarkers);
          const t = 0.5 + (slot + clearance + getSlotOffset(slot, cascadeProgress)) * slotStepT;
          if (t < -0.18 || t > 1.18) return null;
          const pt = evalPolylineAt(physicsNodes, t);
          const cx = pt.x;
          const cy = pt.y;
          const r = getBeadRadius(t, 40);
          const isFocal = slot === 0;
          // Absolute ring index keeps each bead's orientation identical across +1/-1 resets
          const beadIndex = ((count - slot) % ringSize + ringSize) % ringSize;
          const perBeadAngle = beadIndex * 0.72;

          return (
            <Group key={`bead-${slot}`}>
              {/* Luminous ambient halo + subtle ring behind the active focal bead (no blur pass) */}
              {isFocal && (
                <>
                  <Circle cx={cx} cy={cy} r={r * 1.58}>
                    <RadialGradient
                      c={vec(cx, cy)}
                      r={r * 1.58}
                      colors={focalGlowColors}
                      positions={FOCAL_GLOW_POSITIONS}
                    />
                  </Circle>
                  {focalRingOpacity > 0.01 && (
                    <Circle
                      cx={cx}
                      cy={cy}
                      r={r + 3}
                      style="stroke"
                      strokeWidth={2.2}
                      color={isDark ? 'rgba(85, 191, 131, 0.65)' : 'rgba(14, 107, 78, 0.45)'}
                      opacity={focalRingOpacity}
                    />
                  )}
                </>
              )}

              {/* Ultra-fast soft radial drop shadow (zero GPU blur filter overhead) */}
              <Circle cx={cx} cy={cy + 8} r={r * 1.04}>
                <RadialGradient
                  c={vec(cx, cy + 8)}
                  r={r * 1.04}
                  colors={SHADOW_COLORS}
                  positions={SHADOW_POSITIONS}
                />
              </Circle>

              {/* Rotated real transparent PNG bead sprite */}
              {beadSprite && (
                <Group
                  origin={vec(cx, cy)}
                  transform={[{ rotate: perBeadAngle }]}
                >
                  <SkiaImage
                    image={beadSprite}
                    x={cx - r}
                    y={cy - r}
                    width={r * 2}
                    height={r * 2}
                    fit="contain"
                  />
                </Group>
              )}
            </Group>
          );
        })}
      </Canvas>
    );
  };

  const renderFallbackStrand = () => (
    <View
      testID="tasbih-fallback-strand"
      pointerEvents="none"
      style={[styles.fallbackStage, isVertical && styles.fallbackStageVertical]}
    >
      <View style={styles.fallbackCord} />
      <View style={styles.fallbackBeadRow}>
        {[-2, -1, 0, 1, 2].map((slot) => {
          const t = 0.5 + (slot + getSlotOffset(slot, cascadeProgress)) * slotStepT;
          const r = getBeadRadius(t, 40);
          const diameter = Math.round(r * 2);
          const isFocal = slot === 0;
          const arcDip = Math.abs(slot) * Math.abs(slot) * 7;
          const markerAfter = ringMarkers.find((m) => Math.abs(m.relSlot - (slot + 0.5)) < 0.01);
          return (
            <React.Fragment key={`fb-${slot}`}>
              <View
                testID={`tasbih-bead-${isFocal ? 'center' : slot}`}
                style={[
                  styles.fallbackBeadWrap,
                  {
                    width: diameter,
                    height: diameter,
                    transform: [{ translateY: arcDip }],
                  },
                ]}
              >
                <Image
                  source={MATERIAL_SPRITES[material] || MATERIAL_SPRITES.olive}
                  style={{ width: diameter, height: diameter }}
                  resizeMode="contain"
                />
              </View>
              {markerAfter && (
                <View style={styles.fallbackDividerTasselGroup}>
                  <Image
                    testID={`tasbih-brass-divider-${markerAfter.id}`}
                    source={DIVIDER_SPRITE}
                    style={styles.fallbackDivider}
                    resizeMode="contain"
                  />
                  {markerAfter.hasTassel && (
                    <Image
                      testID="tasbih-tassel"
                      source={TASSEL_SPRITE}
                      style={styles.fallbackTassel}
                      resizeMode="contain"
                    />
                  )}
                </View>
              )}
            </React.Fragment>
          );
        })}
      </View>
    </View>
  );

  return (
    <View
      testID="tasbih-bead-arc"
      accessibilityLabel={`Tasbih strand in ${orientation} mode. Swipe bead to count.`}
      style={styles.container}
      {...panResponder.panHandlers}
    >
      <View
        testID="tasbih-bead-swipe-area"
        accessibilityLabel={
          isAtLimit
            ? 'Target reached. Tap Reset to start again.'
            : 'Swipe bead to count dhikr'
        }
        onLayout={handleStageLayout}
        style={styles.stagePressable}
      >
        {SkiaModule ? renderSkiaStrand() : renderFallbackStrand()}
      </View>
    </View>
  );
}

export default React.memo(TasbihBeadTrack);

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  containerHorizontal: {
    height: STAGE_HEIGHT_HORIZONTAL,
  },
  containerVertical: {
    flex: 1,
    width: '100%',
  },
  stagePressable: {
    flex: 1,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  swipeHint: {
    fontFamily: 'Syne-Bold',
    fontSize: 12,
    letterSpacing: 0.2,
    textAlign: 'center',
    marginTop: 4,
    paddingHorizontal: 20,
  },
  fallbackStage: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  fallbackStageVertical: {
    transform: [{ rotate: '90deg' }, { scale: 0.85 }],
  },
  fallbackCord: {
    position: 'absolute',
    left: -16,
    right: -16,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#8C7A63',
  },
  fallbackBeadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    paddingHorizontal: 8,
  },
  fallbackBeadWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  fallbackDivider: {
    width: 18,
    height: 22,
  },
  fallbackDividerTasselGroup: {
    alignItems: 'center',
    position: 'relative',
  },
  fallbackTassel: {
    width: 22,
    height: 36,
    marginTop: -2,
  },
});
