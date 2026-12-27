import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  Animated,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

const VIEWBOX_W = 350;
const VIEWBOX_H = 220;
const SWIPE_THRESHOLD = 20;
const CORD_PATH = 'M 10 156 Q 175 62 340 156';
const TASSEL_PATH = 'M 268 122 L 262 158 M 268 122 L 266 160 M 268 122 L 270 160 M 268 122 L 274 158';
const BRASS_COLORS = ['#FDE68A', '#D97706', '#92400E', '#F59E0B'];
const BRASS_POSITIONS = [0, 0.45, 0.85, 1];
const CORD_COLORS = ['#8C7A63', '#B5A186', '#6E5F4C'];
const CORD_POSITIONS = [0, 0.5, 1];

export const MATERIAL_PALETTES = Object.freeze({
  olive: {
    label: 'Olive',
    colors: ['#E6C99E', '#B0814B', '#76512B', '#3E2712'],
    positions: [0, 0.28, 0.68, 1],
    swatchColors: ['#E6C99E', '#B0814B', '#76512B'],
    gradCxRatio: 0.35,
    gradCyRatio: 0.28,
    textColor: '#FAF9F6',
  },
  amber: {
    label: 'Amber',
    colors: ['#FFF2C2', '#F59E0B', '#B45309', '#78350F', '#451A03'],
    positions: [0, 0.24, 0.62, 0.88, 1],
    swatchColors: ['#FFF2C2', '#F59E0B', '#B45309'],
    gradCxRatio: 0.36,
    gradCyRatio: 0.28,
    textColor: '#FAF9F6',
  },
  obsidian: {
    label: 'Obsidian',
    colors: ['#5B6168', '#2B2F34', '#17191C', '#0B0C0E'],
    positions: [0, 0.32, 0.72, 1],
    swatchColors: ['#5B6168', '#2B2F34', '#17191C'],
    gradCxRatio: 0.36,
    gradCyRatio: 0.28,
    textColor: '#FAF9F6',
  },
  pearl: {
    label: 'Pearl',
    colors: ['#FFFFFF', '#F2EFE9', '#D3DCD6', '#8B948D'],
    positions: [0, 0.35, 0.68, 1],
    swatchColors: ['#FFFFFF', '#F2EFE9', '#D3DCD6'],
    gradCxRatio: 0.34,
    gradCyRatio: 0.26,
    textColor: '#3E4A41',
  },
  lapis: {
    label: 'Lapis',
    colors: ['#93B4E8', '#2B529A', '#173266', '#0B1936'],
    positions: [0, 0.28, 0.68, 1],
    swatchColors: ['#93B4E8', '#2B529A', '#173266'],
    gradCxRatio: 0.36,
    gradCyRatio: 0.28,
    textColor: '#FAF9F6',
  },
});

const BEAD_SPECS = Object.freeze([
  { id: 'outer-left', cx: 42, cy: 138, r: 17, specX: 36, specY: 131, specRx: 5, specRy: 2.5, specAlpha: 0.28 },
  { id: 'mid-left', cx: 116, cy: 110, r: 22, specX: 109, specY: 101, specRx: 6.5, specRy: 3.2, specAlpha: 0.32 },
  { id: 'center', cx: 175, cy: 98, r: 31, specX: 165, specY: 86, specRx: 9, specRy: 4.5, specAlpha: 0.35, focal: true },
  { id: 'mid-right', cx: 234, cy: 110, r: 22, specX: 227, specY: 101, specRx: 6.5, specRy: 3.2, specAlpha: 0.32 },
  { id: 'outer-right', cx: 306, cy: 138, r: 17, specX: 300, specY: 131, specRx: 5, specRy: 2.5, specAlpha: 0.28 },
]);

const DIVIDER_SPECS = Object.freeze([
  { id: 'brass-left', cx: 78, cy: 122, rx: 6, ry: 12, deg: -20 },
  { id: 'brass-right', cx: 268, cy: 122, rx: 6.5, ry: 13, deg: 20 },
]);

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
      skia.Shadow &&
      skia.DashPathEffect &&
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

function toRad(deg) {
  return (deg * Math.PI) / 180;
}

export default function TasbihBeadTrack({
  count = 0,
  material = 'olive',
  orientation = 'horizontal',
  onAdvance,
  isDark = false,
}) {
  const palette = MATERIAL_PALETTES[material] || MATERIAL_PALETTES.olive;
  const isVertical = orientation === 'vertical';
  const [stageSize, setStageSize] = useState({ width: VIEWBOX_W, height: 220 });

  const shiftAnim = useRef(new Animated.Value(0)).current;
  const snapScaleAnim = useRef(new Animated.Value(1)).current;
  const onAdvanceRef = useRef(onAdvance);
  onAdvanceRef.current = onAdvance;
  const isVerticalRef = useRef(isVertical);
  isVerticalRef.current = isVertical;

  const triggerBeadPhysics = useCallback((direction = 1, velocity = 0) => {
    const stepDistance = 26 * (direction >= 0 ? 1 : -1);
    shiftAnim.setValue(stepDistance);
    snapScaleAnim.setValue(0.95);
    Animated.parallel([
      Animated.spring(shiftAnim, {
        toValue: 0,
        velocity: Math.max(-4, Math.min(4, velocity)),
        damping: 14,
        stiffness: 190,
        mass: 0.75,
        useNativeDriver: true,
      }),
      Animated.spring(snapScaleAnim, {
        toValue: 1,
        damping: 12,
        stiffness: 240,
        mass: 0.6,
        useNativeDriver: true,
      }),
    ]).start();
    onAdvanceRef.current?.();
  }, [shiftAnim, snapScaleAnim]);

  const panResponder = useMemo(() => {
    const shouldCaptureSwipe = (_, gestureState) => {
      const primaryDelta = isVerticalRef.current
        ? Math.abs(gestureState.dy)
        : Math.abs(gestureState.dx);
      const secondaryDelta = isVerticalRef.current
        ? Math.abs(gestureState.dx)
        : Math.abs(gestureState.dy);
      return primaryDelta > 8 && primaryDelta >= secondaryDelta;
    };

    return PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponderCapture: shouldCaptureSwipe,
      onMoveShouldSetPanResponder: shouldCaptureSwipe,
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_, gestureState) => {
        const delta = isVerticalRef.current ? gestureState.dy : gestureState.dx;
        const clamped = Math.max(-36, Math.min(36, delta));
        shiftAnim.setValue(clamped);
      },
      onPanResponderRelease: (_, gestureState) => {
        const delta = isVerticalRef.current ? gestureState.dy : gestureState.dx;
        const velocity = isVerticalRef.current ? gestureState.vy : gestureState.vx;
        if (Math.abs(delta) >= SWIPE_THRESHOLD || Math.abs(velocity) >= 0.45) {
          triggerBeadPhysics(delta >= 0 ? 1 : -1, velocity);
        } else {
          Animated.spring(shiftAnim, {
            toValue: 0,
            damping: 16,
            stiffness: 220,
            useNativeDriver: true,
          }).start();
        }
      },
      onPanResponderTerminate: () => {
        Animated.spring(shiftAnim, {
          toValue: 0,
          damping: 16,
          stiffness: 220,
          useNativeDriver: true,
        }).start();
      },
    });
  }, [shiftAnim, triggerBeadPhysics]);

  const handleStageLayout = (event) => {
    const { width, height } = event.nativeEvent.layout;
    if (width > 0 && height > 0) {
      setStageSize({ width, height });
    }
  };

  const width = stageSize.width;
  const height = stageSize.height;

  // Map 350x220 Stitch coordinate system cleanly to current container size
  const geometry = useMemo(() => {
    if (isVertical) {
      const scale = Math.min(height / VIEWBOX_W, width / VIEWBOX_H) * 0.9;
      return {
        scale,
        centerBeadX: width / 2 + 12 * scale,
        centerBeadY: height / 2,
      };
    }
    const scale = Math.min(width / VIEWBOX_W, height / VIEWBOX_H);
    const offsetX = (width - VIEWBOX_W * scale) / 2;
    const offsetY = (height - VIEWBOX_H * scale) / 2;
    return {
      scale,
      offsetX,
      offsetY,
      centerBeadX: offsetX + 175 * scale,
      centerBeadY: offsetY + 98 * scale,
    };
  }, [height, isVertical, width]);

  const animatedTransform = isVertical
    ? [{ translateY: shiftAnim }, { scale: snapScaleAnim }]
    : [{ translateX: shiftAnim }, { scale: snapScaleAnim }];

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
      Shadow,
      DashPathEffect,
      vec,
    } = SkiaModule;

    const shadowColor = isDark ? 'rgba(0, 0, 0, 0.55)' : 'rgba(17, 19, 21, 0.22)';
    const shadowDy = isDark ? 10 : 8;
    const shadowBlur = isDark ? 12 : 9;

    const rootTransform = isVertical
      ? [
          { translateX: width / 2 },
          { translateY: height / 2 },
          { rotate: Math.PI / 2 },
          { scale: geometry.scale },
          { translateX: -VIEWBOX_W / 2 },
          { translateY: -VIEWBOX_H / 2 },
        ]
      : [
          { translateX: geometry.offsetX },
          { translateY: geometry.offsetY },
          { scale: geometry.scale },
        ];

    return (
      <Canvas style={{ width, height }} pointerEvents="none">
        <Group transform={rootTransform}>
          {/* Dual-tone woven braided cord */}
          <Path
            path={CORD_PATH}
            style="stroke"
            strokeWidth={4.5}
            strokeCap="round"
          >
            <SkiaLinearGradient
              start={vec(10, 156)}
              end={vec(340, 156)}
              colors={CORD_COLORS}
              positions={CORD_POSITIONS}
            />
          </Path>
          <Path
            path={CORD_PATH}
            style="stroke"
            strokeWidth={4.5}
            color="rgba(62, 39, 18, 0.25)"
          >
            <DashPathEffect intervals={[3, 4]} />
          </Path>

          {/* Hanging 4-strand woven tassel from right brass divider (imameh) */}
          <Path
            path={TASSEL_PATH}
            style="stroke"
            strokeWidth={2}
            strokeCap="round"
            color="#8C7A63"
          />
          <RoundedRect x={264} y={119} width={8} height={6} r={2}>
            <SkiaLinearGradient
              start={vec(264, 119)}
              end={vec(272, 125)}
              colors={BRASS_COLORS}
              positions={BRASS_POSITIONS}
            />
          </RoundedRect>

          {/* 2 Brushed-brass oval divider beads */}
          {DIVIDER_SPECS.map((divider) => (
            <Group
              key={divider.id}
              origin={vec(divider.cx, divider.cy)}
              transform={[{ rotate: toRad(divider.deg) }]}
            >
              <Oval
                x={divider.cx - divider.rx}
                y={divider.cy - divider.ry}
                width={divider.rx * 2}
                height={divider.ry * 2}
              >
                <SkiaLinearGradient
                  start={vec(divider.cx - divider.rx, divider.cy - divider.ry)}
                  end={vec(divider.cx + divider.rx, divider.cy + divider.ry)}
                  colors={BRASS_COLORS}
                  positions={BRASS_POSITIONS}
                />
                <Shadow dx={0} dy={shadowDy * 0.7} blur={shadowBlur * 0.7} color={shadowColor} />
              </Oval>
            </Group>
          ))}

          {/* 5 Photorealistic 3D shaded beads */}
          {BEAD_SPECS.map((bead) => {
            const gradCx = bead.cx - bead.r + palette.gradCxRatio * bead.r * 2;
            const gradCy = bead.cy - bead.r + palette.gradCyRatio * bead.r * 2;

            return (
              <Group key={bead.id}>
                <Circle cx={bead.cx} cy={bead.cy} r={bead.r}>
                  <RadialGradient
                    c={vec(gradCx, gradCy)}
                    r={bead.r * 1.36}
                    colors={palette.colors}
                    positions={palette.positions}
                  />
                  <Shadow dx={0} dy={shadowDy} blur={shadowBlur} color={shadowColor} />
                </Circle>
                {bead.focal && (
                  <Circle
                    cx={bead.cx}
                    cy={bead.cy}
                    r={bead.r}
                    style="stroke"
                    strokeWidth={1.8}
                    color="#D97706"
                  />
                )}
                <Group
                  origin={vec(bead.specX, bead.specY)}
                  transform={[{ rotate: toRad(-25) }]}
                >
                  <Oval
                    x={bead.specX - bead.specRx}
                    y={bead.specY - bead.specRy}
                    width={bead.specRx * 2}
                    height={bead.specRy * 2}
                    color={`rgba(255, 255, 255, ${bead.specAlpha})`}
                  />
                </Group>
              </Group>
            );
          })}
        </Group>
      </Canvas>
    );
  };

  const renderFallbackStrand = () => {
    const scale = geometry.scale || 1;
    return (
      <View
        testID="tasbih-fallback-strand"
        style={[
          styles.fallbackStage,
          isVertical && styles.fallbackStageVertical,
        ]}
      >
        <View style={styles.fallbackCord} />
        <View style={styles.fallbackBeadRow}>
          {BEAD_SPECS.map((bead, idx) => {
            const diameter = Math.round(bead.r * 2 * Math.min(scale, 1));
            const arcDip = (bead.cy - 98) * 0.55;
            return (
              <React.Fragment key={bead.id}>
                {idx === 1 && <View testID="tasbih-brass-divider-left" style={styles.fallbackDivider} />}
                <View
                  testID={`tasbih-bead-${bead.id}`}
                  style={[
                    styles.fallbackBeadWrap,
                    {
                      width: diameter,
                      height: diameter,
                      borderRadius: diameter / 2,
                      transform: [{ translateY: arcDip }],
                    },
                  ]}
                >
                  <LinearGradient
                    colors={palette.swatchColors}
                    start={{ x: 0.2, y: 0.15 }}
                    end={{ x: 0.85, y: 0.9 }}
                    style={[
                      styles.fallbackBeadSphere,
                      {
                        width: diameter,
                        height: diameter,
                        borderRadius: diameter / 2,
                        borderWidth: bead.focal ? 1.8 : 0,
                        borderColor: bead.focal ? '#D97706' : 'transparent',
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.fallbackSpecular,
                        {
                          width: diameter * 0.3,
                          height: diameter * 0.15,
                          borderRadius: diameter * 0.15,
                          top: diameter * 0.16,
                          left: diameter * 0.18,
                        },
                      ]}
                    />
                  </LinearGradient>
                </View>
                {idx === 3 && (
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
  };

  const centerBadgeSize = Math.max(44, Math.round(58 * geometry.scale));
  const centerFontSize = count >= 100 ? 14 : 17;

  return (
    <View
      testID="tasbih-bead-arc"
      accessibilityLabel={`3D Tasbih strand in ${orientation} mode. Swipe or tap to count.`}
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
          isVertical
            ? 'Swipe up or tap bead to count dhikr'
            : 'Swipe across or tap bead to count dhikr'
        }
        onPress={() => triggerBeadPhysics(1, 0.5)}
        onLayout={handleStageLayout}
        style={styles.stagePressable}
      >
        <Animated.View
          style={[
            styles.animatedStage,
            { transform: animatedTransform },
          ]}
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
                left: geometry.centerBeadX - centerBadgeSize / 2,
                top: geometry.centerBeadY - centerBadgeSize / 2,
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
        </Animated.View>
      </Pressable>

      <Text
        testID="tasbih-swipe-hint"
        style={[
          styles.swipeHint,
          { color: isDark ? '#A4ABA5' : '#3E4A41' },
        ]}
      >
        {isVertical
          ? 'Swipe up or tap bead • Momentum enabled'
          : 'Swipe across or tap bead • Momentum enabled'}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  containerHorizontal: {
    height: 248,
  },
  containerVertical: {
    height: 312,
  },
  stagePressable: {
    flex: 1,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  animatedStage: {
    width: '100%',
    height: '100%',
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
    textShadowColor: 'rgba(0, 0, 0, 0.25)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  swipeHint: {
    fontFamily: 'Syne-Bold',
    fontSize: 12,
    letterSpacing: 0.2,
    textAlign: 'center',
    marginTop: 4,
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
    left: 12,
    right: 12,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#8C7A63',
  },
  fallbackBeadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    paddingHorizontal: 18,
  },
  fallbackBeadWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  fallbackBeadSphere: {
    position: 'relative',
    overflow: 'hidden',
  },
  fallbackSpecular: {
    position: 'absolute',
    backgroundColor: 'rgba(255, 255, 255, 0.34)',
    transform: [{ rotate: '-25deg' }],
  },
  fallbackDivider: {
    width: 11,
    height: 22,
    borderRadius: 6,
    backgroundColor: '#D97706',
  },
  fallbackDividerTasselGroup: {
    alignItems: 'center',
    position: 'relative',
  },
  fallbackTassel: {
    width: 6,
    height: 28,
    marginTop: 2,
    borderRadius: 3,
    backgroundColor: '#8C7A63',
  },
});
