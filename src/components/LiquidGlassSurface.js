import React, { useEffect, useState } from 'react';
import { AccessibilityInfo, Platform, StyleSheet, View } from 'react-native';
import { useTheme } from '../context/ThemeContext';

let cachedGlassModule;
function getGlassEffectModule() {
  if (cachedGlassModule !== undefined) return cachedGlassModule;
  try {
    cachedGlassModule = require('expo-glass-effect');
  } catch {
    cachedGlassModule = null;
  }
  return cachedGlassModule;
}

let cachedBlurModule;
function getBlurModule() {
  if (cachedBlurModule !== undefined) return cachedBlurModule;
  try {
    cachedBlurModule = require('expo-blur');
  } catch {
    cachedBlurModule = null;
  }
  return cachedBlurModule;
}

/**
 * Shared floating Liquid Glass control surface.
 * - iOS 26+ with expo-glass-effect available: renders native GlassView.
 * - Android / unsupported iOS: falls back to expo-blur BlurView with a frosted rim.
 * - Reduce Transparency enabled (or missing native modules): renders solid readable surface.
 */
export default function LiquidGlassSurface({
  children,
  style,
  borderRadius = 28,
  glassEffectStyle = 'regular',
  interactive = false,
  intensity,
  testID = 'liquid-glass-surface',
}) {
  const { theme } = useTheme();
  const isDark = theme.mode === 'dark';
  const [reduceTransparency, setReduceTransparency] = useState(false);

  useEffect(() => {
    let mounted = true;
    if (AccessibilityInfo?.isReduceTransparencyEnabled) {
      AccessibilityInfo.isReduceTransparencyEnabled()
        .then((enabled) => {
          if (mounted) setReduceTransparency(Boolean(enabled));
        })
        .catch(() => {});
    }

    const sub = AccessibilityInfo?.addEventListener?.(
      'reduceTransparencyChanged',
      (enabled) => {
        if (mounted) setReduceTransparency(Boolean(enabled));
      }
    );

    return () => {
      mounted = false;
      sub?.remove?.();
    };
  }, []);

  const surfaceColors = {
    border: isDark ? 'rgba(255, 255, 255, 0.16)' : 'rgba(15, 23, 42, 0.10)',
    highlight: isDark ? 'rgba(255, 255, 255, 0.22)' : 'rgba(255, 255, 255, 0.78)',
    tint: isDark ? 'rgba(18, 38, 28, 0.72)' : 'rgba(255, 255, 255, 0.76)',
    solid: theme.card,
  };

  if (reduceTransparency) {
    return (
      <View
        testID={`${testID}-solid`}
        style={[
          styles.base,
          {
            borderRadius,
            backgroundColor: surfaceColors.solid,
            borderColor: theme.border,
          },
          style,
        ]}
      >
        {children}
      </View>
    );
  }

  const glassModule = Platform.OS === 'ios' ? getGlassEffectModule() : null;
  const canUseNativeGlass =
    Boolean(glassModule?.GlassView) &&
    typeof glassModule?.isLiquidGlassAvailable === 'function' &&
    glassModule.isLiquidGlassAvailable();

  if (canUseNativeGlass) {
    const NativeGlassView = glassModule.GlassView;
    return (
      <NativeGlassView
        testID={`${testID}-native`}
        glassEffectStyle={glassEffectStyle}
        isInteractive={interactive}
        style={[
          styles.base,
          {
            borderRadius,
            borderColor: surfaceColors.border,
          },
          style,
        ]}
      >
        <View
          pointerEvents="none"
          style={[
            styles.specularRim,
            {
              borderRadius,
              borderTopColor: surfaceColors.highlight,
            },
          ]}
        />
        {children}
      </NativeGlassView>
    );
  }

  const blurModule = getBlurModule();
  const resolvedIntensity = intensity ?? (isDark ? 72 : 85);

  if (blurModule?.BlurView) {
    const NativeBlurView = blurModule.BlurView;
    return (
      <View
        testID={`${testID}-blur-wrapper`}
        style={[
          styles.base,
          styles.shadow,
          {
            borderRadius,
            borderColor: surfaceColors.border,
          },
          style,
        ]}
      >
        <NativeBlurView
          testID={`${testID}-blur`}
          intensity={resolvedIntensity}
          tint={isDark ? 'dark' : 'light'}
          experimentalBlurMethod="dimezisBlurView"
          style={[
            StyleSheet.absoluteFillObject,
            {
              borderRadius,
              backgroundColor: isDark
                ? 'rgba(18, 38, 28, 0.56)'
                : 'rgba(255, 255, 255, 0.58)',
            },
          ]}
        />
        <View
          pointerEvents="none"
          style={[
            styles.specularRim,
            {
              borderRadius,
              borderTopColor: surfaceColors.highlight,
              borderLeftColor: isDark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(255, 255, 255, 0.58)',
              borderRightColor: isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(255, 255, 255, 0.36)',
              borderBottomColor: isDark ? 'rgba(0, 0, 0, 0.25)' : 'rgba(15, 23, 42, 0.08)',
            },
          ]}
        />
        <View
          pointerEvents="none"
          style={[
            styles.innerSheen,
            {
              borderRadius,
              backgroundColor: isDark
                ? 'rgba(255, 255, 255, 0.05)'
                : 'rgba(255, 255, 255, 0.24)',
            },
          ]}
        />
        {children}
      </View>
    );
  }

  return (
    <View
      testID={`${testID}-fallback`}
      style={[
        styles.base,
        styles.shadow,
        {
          borderRadius,
          backgroundColor: surfaceColors.tint,
          borderColor: surfaceColors.border,
        },
        style,
      ]}
    >
      <View
        pointerEvents="none"
        style={[
          styles.specularRim,
          {
            borderRadius,
            borderTopColor: surfaceColors.highlight,
          },
        ]}
      />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  shadow: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.14,
    shadowRadius: 20,
    elevation: 10,
  },
  specularRim: {
    ...StyleSheet.absoluteFillObject,
    borderTopWidth: 1.5,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderBottomWidth: 1,
  },
  innerSheen: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '46%',
  },
});
