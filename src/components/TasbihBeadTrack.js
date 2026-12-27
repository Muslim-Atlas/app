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

const BEAD_COUNT = 9;
const SWIPE_THRESHOLD = 22;

export const MATERIAL_PALETTES = {
  'emerald-jade': {
    label: 'Emerald',
    swatch: '#0E8953',
    highlight: '#A7F3D0',
    mid: '#0E8953',
    shadow: '#064E3B',
    idleHighlight: '#6EE7B7',
    idleMid: '#1F6F54',
    idleShadow: '#0B2E20',
    cord: '#5A7D6A',
    rim: '#9DD1A1',
    ring: '#0E8953',
  },
  'olive-wood': {
    label: 'Olive',
    swatch: '#8A6F3A',
    highlight: '#F3DFC1',
    mid: '#8A6F3A',
    shadow: '#3F2E14',
    idleHighlight: '#C9B18A',
    idleMid: '#6E5830',
    idleShadow: '#2E210D',
    cord: '#8C7355',
    rim: '#D8C398',
    ring: '#8A6F3A',
  },
  'mother-of-pearl': {
    label: 'Pearl',
    swatch: '#D9E2EC',
    highlight: '#FFFFFF',
    mid: '#CBD5E1',
    shadow: '#64748B',
    idleHighlight: '#F1F5F9',
    idleMid: '#94A3B8',
    idleShadow: '#475569',
    cord: '#94A3B8',
    rim: '#FFFFFF',
    ring: '#B8C6D6',
  },
  'matte-obsidian': {
    label: 'Obsidian',
    swatch: '#334155',
    highlight: '#94A3B8',
    mid: '#1E293B',
    shadow: '#020617',
    idleHighlight: '#64748B',
    idleMid: '#1E293B',
    idleShadow: '#0F172A',
    cord: '#475569',
    rim: '#94A3B8',
    ring: '#475569',
  },
};

function loadSkia() {
  if (typeof process !== 'undefined' && process.env && process.env.JEST_WORKER_ID) {
    return null;
  }
  try {
    const skia = require('@shopify/react-native-skia');
    if (skia && skia.Canvas && skia.Circle && skia.RadialGradient && skia.vec && skia.Line) {
      return skia;
    }
    return null;
  } catch {
    return null;
  }
}

const SkiaModule = loadSkia();

function getArcOffset(index, count) {
  const center = (count - 1) / 2;
  const dist = (index - center) / center;
  return Math.round(dist * dist * 16);
}

export default function TasbihBeadTrack({
  count = 0,
  material = 'emerald-jade',
  orientation = 'horizontal',
  onAdvance,
  isDark = false,
}) {
  const palette = MATERIAL_PALETTES[material] || MATERIAL_PALETTES['emerald-jade'];
  const isVertical = orientation === 'vertical';
  const [layout, setLayout] = useState({ width: isVertical ? 96 : 320, height: isVertical ? 280 : 88 });

  const shiftAnim = useRef(new Animated.Value(0)).current;
  const onAdvanceRef = useRef(onAdvance);
  onAdvanceRef.current = onAdvance;
  const isVerticalRef = useRef(isVertical);
  isVerticalRef.current = isVertical;

  const triggerBeadPhysics = useCallback((direction = 1, velocity = 0) => {
    const stepDistance = 28 * (direction >= 0 ? 1 : -1);
    shiftAnim.setValue(stepDistance);
    Animated.spring(shiftAnim, {
      toValue: 0,
      velocity: Math.max(-4, Math.min(4, velocity)),
      damping: 14,
      stiffness: 190,
      mass: 0.75,
      useNativeDriver: true,
    }).start();
    onAdvanceRef.current?.();
  }, [shiftAnim]);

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

  const handleLayout = (event) => {
    const { width, height } = event.nativeEvent.layout;
    if (width > 0 && height > 0) {
      setLayout({ width, height });
    }
  };

  const activeIndex = count % BEAD_COUNT;
  const animatedTransform = isVertical
    ? [{ translateY: shiftAnim }]
    : [{ translateX: shiftAnim }];

  const renderSkiaBeads = () => {
    const { Canvas, Circle, Line, RadialGradient, vec } = SkiaModule;
    const width = layout.width;
    const height = layout.height;
    const centerIndex = Math.floor(BEAD_COUNT / 2);

    return (
      <Canvas style={{ width, height }} pointerEvents="none">
        {isVertical ? (
          <Line
            p1={vec(width / 2, 10)}
            p2={vec(width / 2, height - 10)}
            color={palette.cord}
            style="stroke"
            strokeWidth={3}
          />
        ) : (
          <Line
            p1={vec(14, height / 2 + 4)}
            p2={vec(width - 14, height / 2 + 4)}
            color={palette.cord}
            style="stroke"
            strokeWidth={3}
          />
        )}
        {Array.from({ length: BEAD_COUNT }).map((_, index) => {
          const isFocal = index === centerIndex;
          const isLit = (index + count) % 2 === 0 || isFocal;
          const radius = isFocal ? 18 : 13;

          const cx = isVertical
            ? width / 2
            : 26 + ((width - 52) / (BEAD_COUNT - 1)) * index;
          const cy = isVertical
            ? 24 + ((height - 48) / (BEAD_COUNT - 1)) * index
            : height / 2 - 4 + getArcOffset(index, BEAD_COUNT);

          const colors = isLit
            ? [palette.highlight, palette.mid, palette.shadow]
            : [palette.idleHighlight, palette.idleMid, palette.idleShadow];

          return (
            <React.Fragment key={index}>
              {/* Soft cast shadow */}
              <Circle
                cx={cx + 2}
                cy={cy + 4}
                r={radius}
                color={isDark ? 'rgba(0,0,0,0.45)' : 'rgba(11,46,32,0.22)'}
              />
              {/* 3D shaded bead */}
              <Circle cx={cx} cy={cy} r={radius}>
                <RadialGradient
                  c={vec(cx - radius * 0.34, cy - radius * 0.34)}
                  r={radius * 1.35}
                  colors={colors}
                />
              </Circle>
              {/* Specular glint */}
              <Circle
                cx={cx - radius * 0.32}
                cy={cy - radius * 0.32}
                r={radius * 0.24}
                color="rgba(255,255,255,0.55)"
              />
            </React.Fragment>
          );
        })}
      </Canvas>
    );
  };

  const renderFallbackBeads = () => {
    const centerIndex = Math.floor(BEAD_COUNT / 2);
    return (
      <View
        style={[
          styles.fallbackTrack,
          isVertical ? styles.fallbackTrackVertical : styles.fallbackTrackHorizontal,
        ]}
      >
        <View
          style={[
            isVertical ? styles.cordVertical : styles.cordHorizontal,
            { backgroundColor: palette.cord },
          ]}
        />
        {Array.from({ length: BEAD_COUNT }).map((_, index) => {
          const isFocal = index === centerIndex;
          const isLit = index === activeIndex || isFocal;
          const size = isFocal ? 34 : 24;
          const arcOffset = isVertical ? 0 : getArcOffset(index, BEAD_COUNT);

          return (
            <View
              key={index}
              style={[
                styles.beadWrapper,
                {
                  width: size,
                  height: size,
                  borderRadius: size / 2,
                  transform: isVertical ? [] : [{ translateY: arcOffset }],
                },
              ]}
            >
              <LinearGradient
                colors={
                  isLit
                    ? [palette.highlight, palette.mid, palette.shadow]
                    : [palette.idleHighlight, palette.idleMid, palette.idleShadow]
                }
                start={{ x: 0.2, y: 0.15 }}
                end={{ x: 0.85, y: 0.9 }}
                style={[
                  styles.beadSphere,
                  {
                    width: size,
                    height: size,
                    borderRadius: size / 2,
                    borderColor: isFocal ? palette.rim : 'transparent',
                    borderWidth: isFocal ? 1.5 : 0,
                  },
                ]}
              >
                <View
                  style={[
                    styles.specularGlint,
                    {
                      width: size * 0.26,
                      height: size * 0.26,
                      borderRadius: size * 0.13,
                      top: size * 0.18,
                      left: size * 0.2,
                    },
                  ]}
                />
              </LinearGradient>
            </View>
          );
        })}
      </View>
    );
  };

  return (
    <View
      testID="tasbih-bead-arc"
      accessibilityLabel={`Tasbih beads in ${orientation} mode. Swipe or tap to advance.`}
      onLayout={handleLayout}
      style={[
        styles.trackContainer,
        isVertical ? styles.trackVertical : styles.trackHorizontal,
      ]}
      {...panResponder.panHandlers}
    >
      <Pressable
        testID="tasbih-bead-swipe-area"
        accessibilityRole="button"
        accessibilityLabel={isVertical ? 'Swipe or tap beads vertically to count' : 'Swipe or tap beads horizontally to count'}
        onPress={() => triggerBeadPhysics(1, 0.5)}
        style={styles.pressableFill}
      >
        <Animated.View
          style={[
            styles.animatedLayer,
            { transform: animatedTransform },
          ]}
        >
          {SkiaModule ? renderSkiaBeads() : renderFallbackBeads()}
        </Animated.View>
      </Pressable>
      <Text
        style={[
          styles.swipeHint,
          { color: isDark ? 'rgba(248,250,252,0.5)' : 'rgba(15,23,42,0.45)' },
        ]}
      >
        {isVertical ? 'Swipe ↕' : 'Swipe ↔ or tap beads'}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  trackContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  trackHorizontal: {
    width: '100%',
    height: 98,
  },
  trackVertical: {
    width: 86,
    height: 280,
  },
  pressableFill: {
    flex: 1,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  animatedLayer: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fallbackTrack: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'space-between',
    position: 'relative',
  },
  fallbackTrackHorizontal: {
    flexDirection: 'row',
    paddingHorizontal: 10,
  },
  fallbackTrackVertical: {
    flexDirection: 'column',
    paddingVertical: 10,
  },
  cordHorizontal: {
    position: 'absolute',
    left: 14,
    right: 14,
    top: '50%',
    height: 3,
    borderRadius: 2,
    opacity: 0.75,
  },
  cordVertical: {
    position: 'absolute',
    top: 12,
    bottom: 12,
    left: '50%',
    width: 3,
    marginLeft: -1.5,
    borderRadius: 2,
    opacity: 0.75,
  },
  beadWrapper: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  beadSphere: {
    position: 'relative',
    overflow: 'hidden',
  },
  specularGlint: {
    position: 'absolute',
    backgroundColor: 'rgba(255, 255, 255, 0.55)',
  },
  swipeHint: {
    fontFamily: 'Syne-Bold',
    fontSize: 10,
    marginTop: 2,
  },
});
