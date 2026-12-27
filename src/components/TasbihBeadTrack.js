import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Dimensions,
  Image,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { createTasbihString } from '../utils/tasbihStringPhysics';

const SCREEN_WIDTH = Dimensions.get('window').width || 390;
const STAGE_HEIGHT_HORIZONTAL = 248;
const STAGE_HEIGHT_VERTICAL = 312;
const SWIPE_THRESHOLD = 18;
const TAP_SLOP = 10;

// Slot spacing along the quadratic Bezier parameter t in [0, 1]
// Extra slots beyond 0 and 1 ensure beads continuously enter/exit off-screen.
const BEAD_SLOT_INDICES = Object.freeze([-4, -3, -2, -1, 0, 1, 2, 3, 4]);
const SLOT_STEP_T = 0.145;
const CASCADE_STAGE1_END = 0.55;
const CASCADE_STAGE1_CENTER_OFFSET = 0.85;
const CASCADE_STAGGER_PER_SLOT = 0.06;
const BRASS_COLORS = ['#FDE68A', '#D97706', '#92400E', '#F59E0B'];

function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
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
      return dir * (p / CASCADE_STAGE1_END) * CASCADE_STAGE1_CENTER_OFFSET;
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
  const q = easeOutCubic(staggeredRaw);
  return dir * q;
}
const BRASS_POSITIONS = [0, 0.45, 0.85, 1];
const CORD_COLORS = ['#8C7A63', '#B5A186', '#6E5F4C'];
const CORD_POSITIONS = [0, 0.5, 1];

export const MATERIAL_TEXTURES = Object.freeze({
  olive: require('../../assets/tasbih-textures/olive.jpg'),
  amber: require('../../assets/tasbih-textures/amber.jpg'),
  obsidian: require('../../assets/tasbih-textures/obsidian.jpg'),
  pearl: require('../../assets/tasbih-textures/pearl.jpg'),
  lapis: require('../../assets/tasbih-textures/lapis.jpg'),
});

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
      skia.Canvas &&
      skia.Group &&
      skia.Path &&
      skia.Circle &&
      skia.Oval &&
      skia.RoundedRect &&
      skia.RadialGradient &&
      skia.LinearGradient &&
      skia.ImageShader &&
      skia.Shadow &&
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

function getBeadRadius(t, focalR = 32) {
  const distFromCenter = Math.abs(t - 0.5);
  const factor = Math.max(0.46, 1 - distFromCenter * 1.15);
  return focalR * factor;
}

function getCurveEndpoints(width, height, isVertical) {
  if (isVertical) {
    const midX = width / 2;
    const bulgeX = midX + Math.min(72, width * 0.22);
    return {
      p0: { x: midX - 26, y: -36 },
      p1: { x: bulgeX, y: height / 2 },
      p2: { x: midX - 26, y: height + 36 },
    };
  }
  const endY = height * 0.72;
  const ctrlY = height * 0.14;
  return {
    p0: { x: -48, y: endY },
    p1: { x: width / 2, y: ctrlY },
    p2: { x: width + 48, y: endY },
  };
}

function buildCordSvgPath(nodes) {
  if (!nodes || nodes.length < 2) return '';
  let d = `M ${nodes[0].x.toFixed(1)} ${nodes[0].y.toFixed(1)}`;
  for (let i = 1; i < nodes.length - 1; i += 1) {
    const midX = ((nodes[i].x + nodes[i + 1].x) / 2).toFixed(1);
    const midY = ((nodes[i].y + nodes[i + 1].y) / 2).toFixed(1);
    d += ` Q ${nodes[i].x.toFixed(1)} ${nodes[i].y.toFixed(1)} ${midX} ${midY}`;
  }
  const last = nodes[nodes.length - 1];
  d += ` L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`;
  return d;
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

function useSkiaTexture(material) {
  if (!SkiaModule) return null;
  // eslint-disable-next-line react-hooks/rules-of-hooks
  return SkiaModule.useImage(MATERIAL_TEXTURES[material] || MATERIAL_TEXTURES.olive);
}

const PHYSICS_NODE_COUNT = 11;

export default function TasbihBeadTrack({
  count = 0,
  material = 'olive',
  orientation = 'horizontal',
  onAdvance,
  isDark = false,
  isAtLimit = false,
}) {
  const palette = MATERIAL_PALETTES[material] || MATERIAL_PALETTES.olive;
  const isVertical = orientation === 'vertical';
  const defaultHeight = isVertical ? STAGE_HEIGHT_VERTICAL : STAGE_HEIGHT_HORIZONTAL;
  const [stageSize, setStageSize] = useState({ width: SCREEN_WIDTH, height: defaultHeight });

  // Two-stage cascade progress in [-1, 1]
  // Stage 1 (0 -> 0.55): solo center bead push
  // Stage 2 (0.55 -> 1.0): bump & chain cascade
  const [cascadeProgress, setCascadeProgress] = useState(0);
  const cascadeRafRef = useRef(null);
  const cascadeValueRef = useRef(0);
  const pendingAdvanceRef = useRef(false);

  // Coupled string physics engine
  const [, setPhysicsTick] = useState(0);
  const physicsRafRef = useRef(null);
  const lastFrameTimeRef = useRef(0);

  const onAdvanceRef = useRef(onAdvance);
  onAdvanceRef.current = onAdvance;
  const isVerticalRef = useRef(isVertical);
  isVerticalRef.current = isVertical;
  const isAtLimitRef = useRef(isAtLimit);
  isAtLimitRef.current = isAtLimit;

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

  const animateCascadeToAdvance = useCallback((direction = 1, startMagnitude = null) => {
    if (cascadeRafRef.current) {
      cancelAnimationFrame(cascadeRafRef.current);
      cascadeRafRef.current = null;
      if (pendingAdvanceRef.current) {
        pendingAdvanceRef.current = false;
        onAdvanceRef.current?.();
      }
    }
    const dir = direction >= 0 ? 1 : -1;
    const current = cascadeValueRef.current;
    const startP = startMagnitude !== null
      ? Math.max(0, Math.min(1, startMagnitude))
      : (current * dir > 0 ? Math.min(1, Math.abs(current)) : 0);
    const remaining = 1 - startP;
    const duration = Math.max(140, Math.round(300 * remaining));
    const startTime = Date.now();
    pendingAdvanceRef.current = true;

    const tick = () => {
      const elapsed = Date.now() - startTime;
      const frac = Math.min(1, elapsed / duration);
      const nextP = startP + remaining * frac;
      const nextVal = dir * nextP;
      cascadeValueRef.current = nextVal;
      setCascadeProgress(nextVal);
      if (frac < 1) {
        cascadeRafRef.current = requestAnimationFrame(tick);
      } else {
        cascadeRafRef.current = null;
        if (pendingAdvanceRef.current) {
          pendingAdvanceRef.current = false;
          onAdvanceRef.current?.();
        }
        cascadeValueRef.current = 0;
        setCascadeProgress(0);
      }
    };
    cascadeRafRef.current = requestAnimationFrame(tick);
  }, []);

  const animateSpringBack = useCallback(() => {
    if (cascadeRafRef.current) {
      cancelAnimationFrame(cascadeRafRef.current);
      cascadeRafRef.current = null;
    }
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
  }, []);

  useEffect(() => () => {
    if (physicsRafRef.current) cancelAnimationFrame(physicsRafRef.current);
    if (cascadeRafRef.current) cancelAnimationFrame(cascadeRafRef.current);
  }, []);

  const triggerAdvance = useCallback((direction = 1) => {
    if (isAtLimitRef.current) {
      // Gentle elastic tug when at target limit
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
  }, [animateCascadeToAdvance, startPhysicsLoop]);

  const touchModeRef = useRef('none'); // 'center' | 'string'
  const grabbedNodeRef = useRef(-1);
  const touchStartRef = useRef({ x: 0, y: 0 });

  const panResponder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (evt) => {
      const { locationX, locationY } = evt.nativeEvent;
      touchStartRef.current = { x: locationX, y: locationY };

      const centerPt = evalQuadBezier(
        curveRef.current.p0,
        curveRef.current.p1,
        curveRef.current.p2,
        0.5
      );
      const distToCenter = Math.hypot(locationX - centerPt.x, locationY - centerPt.y);

      if (distToCenter <= 46) {
        touchModeRef.current = 'center';
        grabbedNodeRef.current = -1;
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
      const dist = Math.hypot(gestureState.dx, gestureState.dy);
      if (touchModeRef.current === 'center') {
        const delta = isVerticalRef.current ? gestureState.dy : gestureState.dx;
        const velocity = isVerticalRef.current ? gestureState.vy : gestureState.vx;
        if (dist <= TAP_SLOP) {
          triggerAdvance(1);
        } else if (Math.abs(delta) >= SWIPE_THRESHOLD || Math.abs(velocity) >= 0.45) {
          triggerAdvance(delta >= 0 ? 1 : -1);
        } else {
          animateSpringBack();
        }
      } else if (touchModeRef.current === 'string') {
        const delta = isVerticalRef.current ? gestureState.dy : gestureState.dx;
        const perpDelta = isVerticalRef.current ? gestureState.dx : gestureState.dy;
        const velocity = isVerticalRef.current ? gestureState.vy : gestureState.vx;
        physicsRef.current?.release();
        startPhysicsLoop();
        if (
          (Math.abs(delta) >= SWIPE_THRESHOLD * 1.5 || Math.abs(velocity) >= 0.45) &&
          Math.abs(delta) > Math.abs(perpDelta)
        ) {
          triggerAdvance(delta >= 0 ? 1 : -1);
        }
      }
      touchModeRef.current = 'none';
      grabbedNodeRef.current = -1;
    },
    onPanResponderTerminate: () => {
      if (touchModeRef.current === 'string') {
        physicsRef.current?.release();
        startPhysicsLoop();
      }
      animateSpringBack();
      touchModeRef.current = 'none';
      grabbedNodeRef.current = -1;
    },
  }), [animateSpringBack, startPhysicsLoop, triggerAdvance]);

  const handleStageLayout = (event) => {
    const { width: nextW, height: nextH } = event.nativeEvent.layout;
    if (nextW > 0 && nextH > 0) {
      setStageSize({ width: nextW, height: nextH });
    }
  };

  const textureImage = useSkiaTexture(material);
  const physicsNodes = physicsRef.current?.getNodes() || restNodes;
  const cordSvgPath = buildCordSvgPath(physicsNodes);

  // Center focal bead position locked 1:1 to exact rendered cord polyline
  const focalBeadPos = evalPolylineAt(
    physicsNodes,
    0.5 + getSlotOffset(0, cascadeProgress) * SLOT_STEP_T
  );
  const centerBeadX = focalBeadPos.x;
  const centerBeadY = focalBeadPos.y;

  const dividerSlots = [-1.5, 1.5];
  const rightDividerT = Math.max(
    -0.2,
    Math.min(1.2, 0.5 + (1.5 + getSlotOffset(1.5, cascadeProgress)) * SLOT_STEP_T)
  );
  const rightDividerPt = evalPolylineAt(physicsNodes, rightDividerT);
  const tasselX = rightDividerPt.x;
  const tasselY = rightDividerPt.y;

  const renderSkiaStrand = () => {
    const {
      Canvas,
      Group,
      Path,
      Circle,
      Oval,
      RoundedRect,
      RadialGradient,
      LinearGradient: SkiaLinearGradient,
      ImageShader,
      Shadow,
      DashPathEffect,
      vec,
    } = SkiaModule;

    const shadowColor = isDark ? 'rgba(0, 0, 0, 0.58)' : 'rgba(17, 19, 21, 0.24)';
    const shadowDy = isDark ? 10 : 8;
    const shadowBlur = isDark ? 12 : 9;

    const tasselPath = isVertical
      ? `M ${tasselX} ${tasselY} L ${tasselX - 28} ${tasselY - 5} M ${tasselX} ${tasselY} L ${tasselX - 30} ${tasselY - 1.5} M ${tasselX} ${tasselY} L ${tasselX - 30} ${tasselY + 1.5} M ${tasselX} ${tasselY} L ${tasselX - 28} ${tasselY + 5}`
      : `M ${tasselX} ${tasselY} L ${tasselX - 6} ${tasselY + 34} M ${tasselX} ${tasselY} L ${tasselX - 2} ${tasselY + 37} M ${tasselX} ${tasselY} L ${tasselX + 2} ${tasselY + 37} M ${tasselX} ${tasselY} L ${tasselX + 6} ${tasselY + 34}`;

    return (
      <Canvas
        style={{ position: 'absolute', top: 0, left: 0, width, height }}
        pointerEvents="none"
      >
        {/* Continuous braided cord spanning edge-to-edge */}
        <Path
          path={cordSvgPath}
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
          path={cordSvgPath}
          style="stroke"
          strokeWidth={4.5}
          color="rgba(62, 39, 18, 0.25)"
        >
          <DashPathEffect intervals={[3, 4]} />
        </Path>

        {/* Hanging 4-strand woven tassel anchored to right brass divider */}
        <Path
          path={tasselPath}
          style="stroke"
          strokeWidth={2}
          strokeCap="round"
          color="#8C7A63"
        />
        <RoundedRect x={tasselX - 4} y={tasselY - 3} width={8} height={6} r={2}>
          <SkiaLinearGradient
            start={vec(tasselX - 4, tasselY - 3)}
            end={vec(tasselX + 4, tasselY + 3)}
            colors={BRASS_COLORS}
            positions={BRASS_POSITIONS}
          />
        </RoundedRect>

        {/* Sliding brass divider beads */}
        {dividerSlots.map((slot) => {
          const t = 0.5 + (slot + getSlotOffset(slot, cascadeProgress)) * SLOT_STEP_T;
          if (t < -0.15 || t > 1.15) return null;
          const pt = evalPolylineAt(physicsNodes, t);
          const cx = pt.x;
          const cy = pt.y;
          const rx = 6;
          const ry = 12;
          return (
            <Group
              key={`div-${slot}`}
              origin={vec(cx, cy)}
              transform={[{ rotate: pt.angle }]}
            >
              <Oval x={cx - rx} y={cy - ry} width={rx * 2} height={ry * 2}>
                <SkiaLinearGradient
                  start={vec(cx - rx, cy - ry)}
                  end={vec(cx + rx, cy + ry)}
                  colors={BRASS_COLORS}
                  positions={BRASS_POSITIONS}
                />
                <Shadow dx={0} dy={shadowDy * 0.7} blur={shadowBlur * 0.7} color={shadowColor} />
              </Oval>
            </Group>
          );
        })}

        {/* Sliding 3D photographic-textured beads extending off-screen */}
        {BEAD_SLOT_INDICES.map((slot) => {
          const t = 0.5 + (slot + getSlotOffset(slot, cascadeProgress)) * SLOT_STEP_T;
          if (t < -0.18 || t > 1.18) return null;
          const pt = evalPolylineAt(physicsNodes, t);
          const cx = pt.x;
          const cy = pt.y;
          const r = getBeadRadius(t, 32);
          const isFocal = Math.abs(t - 0.5) < 0.06;

          const gradCx = cx - r * 0.32;
          const gradCy = cy - r * 0.32;
          const specCx = cx - r * 0.34;
          const specCy = cy - r * 0.34;
          const uvScale = 1.45;
          const uvOffsetX = ((Math.abs(slot * 17) % 10) / 10 - 0.5) * r * 0.55;
          const uvOffsetY = ((Math.abs(slot * 29) % 10) / 10 - 0.5) * r * 0.55;

          const boreCos = Math.cos(pt.angle) * r * 0.92;
          const boreSin = Math.sin(pt.angle) * r * 0.92;

          return (
            <Group key={`bead-${slot}`}>
              {/* Drop shadow + photographic bead texture with per-slot grain offset */}
              <Circle cx={cx} cy={cy} r={r}>
                {textureImage ? (
                  <ImageShader
                    image={textureImage}
                    fit="cover"
                    rect={{
                      x: cx - r * uvScale + uvOffsetX,
                      y: cy - r * uvScale + uvOffsetY,
                      width: r * 2 * uvScale,
                      height: r * 2 * uvScale,
                    }}
                  />
                ) : (
                  <RadialGradient
                    c={vec(gradCx, gradCy)}
                    r={r * 1.45}
                    colors={palette.colors}
                    positions={palette.positions}
                  />
                )}
                <Shadow dx={0} dy={6} blur={10} color="rgba(17, 19, 21, 0.22)" />
              </Circle>

              {/* Realistic 3D spherical form shading overlay on top of photographic texture */}
              <Circle cx={cx} cy={cy} r={r}>
                <RadialGradient
                  c={vec(gradCx, gradCy)}
                  r={r * 1.45}
                  colors={[
                    'rgba(255, 255, 255, 0.08)',
                    'rgba(0, 0, 0, 0.0)',
                    'rgba(0, 0, 0, 0.38)',
                    'rgba(0, 0, 0, 0.68)',
                  ]}
                  positions={[0, 0.38, 0.78, 1]}
                />
              </Circle>

              {/* Subtle bounced rim light on the lower-right edge */}
              <Circle cx={cx} cy={cy} r={r}>
                <RadialGradient
                  c={vec(cx + r * 0.58, cy + r * 0.58)}
                  r={r * 0.72}
                  colors={['rgba(255, 250, 240, 0.14)', 'rgba(255, 250, 240, 0)']}
                  positions={[0, 1]}
                />
              </Circle>

              {/* Subtle warm-gold metallic rim on focal bead */}
              {isFocal && (
                <Circle
                  cx={cx}
                  cy={cy}
                  r={r - 0.75}
                  style="stroke"
                  strokeWidth={1.5}
                  color="rgba(217, 178, 102, 0.55)"
                />
              )}

              {/* Physical cord bore-hole shadows where cord threads through bead */}
              <Circle cx={cx - boreCos} cy={cy - boreSin} r={3.2} color="rgba(0, 0, 0, 0.55)" />
              <Circle cx={cx + boreCos} cy={cy + boreSin} r={3.2} color="rgba(0, 0, 0, 0.55)" />

              {/* Soft feathered specular catchlight */}
              <Circle cx={specCx} cy={specCy} r={r * 0.42}>
                <RadialGradient
                  c={vec(specCx, specCy)}
                  r={r * 0.42}
                  colors={[
                    'rgba(255, 255, 255, 0.38)',
                    'rgba(255, 255, 255, 0.08)',
                    'rgba(255, 255, 255, 0)',
                  ]}
                  positions={[0, 0.55, 1]}
                />
              </Circle>
            </Group>
          );
        })}
      </Canvas>
    );
  };

  const renderFallbackStrand = () => (
    <View
      testID="tasbih-fallback-strand"
      style={[styles.fallbackStage, isVertical && styles.fallbackStageVertical]}
    >
      <View style={styles.fallbackCord} />
      <View style={styles.fallbackBeadRow}>
        {[-2, -1, 0, 1, 2].map((slot) => {
          const t = 0.5 + (slot + getSlotOffset(slot, cascadeProgress)) * SLOT_STEP_T;
          const r = getBeadRadius(t, 30);
          const diameter = Math.round(r * 2);
          const isFocal = slot === 0;
          const arcDip = Math.abs(slot) * Math.abs(slot) * 7;
          return (
            <React.Fragment key={`fb-${slot}`}>
              {slot === -1 && (
                <View testID="tasbih-brass-divider-left" style={styles.fallbackDivider} />
              )}
              <View
                testID={`tasbih-bead-${slot === 0 ? 'center' : slot}`}
                style={[
                  styles.fallbackBeadWrap,
                  {
                    width: diameter,
                    height: diameter,
                    borderRadius: diameter / 2,
                    transform: [{ translateY: arcDip }],
                    borderWidth: isFocal ? 1.5 : 0,
                    borderColor: isFocal ? 'rgba(217, 178, 102, 0.55)' : 'transparent',
                    overflow: 'hidden',
                  },
                ]}
              >
                <Image
                  source={MATERIAL_TEXTURES[material] || MATERIAL_TEXTURES.olive}
                  style={StyleSheet.absoluteFill}
                  resizeMode="cover"
                />
                <LinearGradient
                  colors={['rgba(255,255,255,0.22)', 'rgba(0,0,0,0)', 'rgba(0,0,0,0.48)']}
                  start={{ x: 0.2, y: 0.15 }}
                  end={{ x: 0.85, y: 0.9 }}
                  style={StyleSheet.absoluteFill}
                />
              </View>
              {slot === 1 && (
                <View style={styles.fallbackDividerTasselGroup}>
                  <View testID="tasbih-brass-divider-right" style={styles.fallbackDivider} />
                  <View testID="tasbih-tassel" style={styles.fallbackTassel} />
                </View>
              )}
            </React.Fragment>
          );
        })}
      </View>
    </View>
  );

  const centerBadgeSize = 58;
  const centerFontSize = count >= 100 ? 14 : 17;

  const captionText = isAtLimit
    ? 'Target reached · Tap Reset to start again'
    : isVertical
      ? 'Swipe up or tap bead'
      : 'Swipe across or tap bead';

  return (
    <View
      testID="tasbih-bead-arc"
      accessibilityLabel={`Tasbih strand in ${orientation} mode. Swipe or tap center bead to count.`}
      style={[
        styles.container,
        isVertical ? styles.containerVertical : styles.containerHorizontal,
      ]}
      {...panResponder.panHandlers}
    >
      <Pressable
        testID="tasbih-bead-swipe-area"
        accessibilityRole="button"
        accessibilityLabel={
          isAtLimit
            ? 'Target reached. Tap Reset to start again.'
            : isVertical
              ? 'Swipe up or tap bead to count dhikr'
              : 'Swipe across or tap bead to count dhikr'
        }
        onLayout={handleStageLayout}
        onPress={() => triggerAdvance(1)}
        style={styles.stagePressable}
      >
        {SkiaModule ? renderSkiaStrand() : renderFallbackStrand()}

        {/* Live count stamped directly on the center focal bead */}
        <View
          pointerEvents="none"
          style={[
            styles.centerBeadCountOverlay,
            {
              width: centerBadgeSize,
              height: centerBadgeSize,
              left: centerBeadX - centerBadgeSize / 2,
              top: centerBeadY - centerBadgeSize / 2,
            },
          ]}
        >
          <Text
            testID="tasbih-center-bead-count"
            style={[
              styles.centerBeadCountText,
              {
                fontSize: centerFontSize,
                color: palette.textColor,
              },
            ]}
          >
            {count}
          </Text>
        </View>
      </Pressable>

      <Text
        testID="tasbih-swipe-hint"
        style={[
          styles.swipeHint,
          { color: isAtLimit ? (isDark ? '#55BF83' : '#0E6B4E') : (isDark ? '#A4ABA5' : '#3E4A41') },
        ]}
      >
        {captionText}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  containerHorizontal: {
    height: STAGE_HEIGHT_HORIZONTAL,
  },
  containerVertical: {
    height: STAGE_HEIGHT_VERTICAL,
  },
  stagePressable: {
    flex: 1,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  centerBeadCountOverlay: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerBeadCountText: {
    fontFamily: 'Unbounded-Bold',
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
    textShadowColor: 'rgba(0, 0, 0, 0.35)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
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
    width: 10,
    height: 20,
    borderRadius: 5,
    backgroundColor: '#D97706',
  },
  fallbackDividerTasselGroup: {
    alignItems: 'center',
    position: 'relative',
  },
  fallbackTassel: {
    width: 6,
    height: 26,
    marginTop: 2,
    borderRadius: 3,
    backgroundColor: '#8C7A63',
  },
});
