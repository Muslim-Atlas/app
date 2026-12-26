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

function checkNativeLiquidGlassAvailable(glassModule) {
  if (!glassModule?.GlassView || typeof glassModule?.isLiquidGlassAvailable !== 'function') {
    return false;
  }
  try {
    return Boolean(glassModule.isLiquidGlassAvailable());
  } catch {
    return false;
  }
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

const LIQUID_GLASS_RIM_SKSL = `
uniform float2 uSize;
uniform float uRadius;
uniform float uIsDark;

float sdRoundedRect(float2 p, float2 b, float r) {
  float2 q = abs(p) - b + float2(r);
  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
}

half4 main(float2 fragCoord) {
  float2 halfSize = uSize * 0.5;
  float2 p = fragCoord - halfSize;
  float r = min(uRadius, min(halfSize.x, halfSize.y));
  float d = sdRoundedRect(p, halfSize, r);

  if (d > 0.0) {
    return half4(0.0);
  }

  float edgeDist = -d;
  float rimBand = exp(-edgeDist * 0.22);
  float sharpRim = exp(-edgeDist * 1.10);

  float ny = p.y / max(halfSize.y, 1.0);
  float nx = p.x / max(halfSize.x, 1.0);

  float topLight = clamp(1.0 - (ny + 0.85) * 0.85, 0.0, 1.0);
  float bottomBounce = clamp((ny - 0.32) * 1.25, 0.0, 1.0);
  float radialSheen = clamp(1.0 - abs(nx) * 0.50, 0.0, 1.0);

  // Subtle chromatic dispersion along the convex glass meniscus
  float prism = rimBand * (1.0 - sharpRim) * mix(0.14, 0.10, uIsDark);
  float3 chromatic = float3(
    prism * (0.95 + 0.12 * nx),
    prism * 1.0,
    prism * (0.95 - 0.12 * nx)
  );

  // Pure luminous white in light mode, soft emerald-white tint in dark mode (premultiplied ONCE)
  float3 highlightColor = mix(float3(1.0, 1.0, 1.0), float3(0.88, 0.99, 0.95), uIsDark);
  float topLip = sharpRim * topLight * mix(0.55, 0.35, uIsDark);
  float innerLens = rimBand * (topLight * 0.16 + bottomBounce * 0.12) * radialSheen;
  float bodyGlaze = (1.0 - ny * 0.35) * mix(0.08, 0.04, uIsDark);

  float alpha = clamp(topLip + innerLens + bodyGlaze, 0.0, 0.62);
  float3 premulCol = highlightColor * alpha + chromatic * 0.35;

  return half4(premulCol, clamp(alpha + prism * 0.22, 0.0, 0.68));
}
`;

let cachedSkiaRuntime;
function getSkiaLiquidGlassRuntime() {
  if (cachedSkiaRuntime !== undefined) return cachedSkiaRuntime;
  try {
    const skiaMod = require('@shopify/react-native-skia');
    if (
      skiaMod?.Canvas &&
      skiaMod?.Fill &&
      skiaMod?.Shader &&
      typeof skiaMod?.Skia?.RuntimeEffect?.Make === 'function'
    ) {
      const effect = skiaMod.Skia.RuntimeEffect.Make(LIQUID_GLASS_RIM_SKSL);
      if (effect) {
        cachedSkiaRuntime = {
          Canvas: skiaMod.Canvas,
          Fill: skiaMod.Fill,
          Shader: skiaMod.Shader,
          effect,
        };
        return cachedSkiaRuntime;
      }
    }
  } catch {
    // Skia native JSI not available (e.g. Jest)
  }
  cachedSkiaRuntime = null;
  return cachedSkiaRuntime;
}

/**
 * Shared floating Liquid Glass control surface.
 * - iOS 26+ with expo-glass-effect available: renders native GlassView.
 * - Android / unsupported iOS: combines live expo-blur (dimezisBlurView) backdrop blur
 *   with a @shopify/react-native-skia SkSL optical meniscus & specular rim shader.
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
  const [surfaceSize, setSurfaceSize] = useState({ width: 0, height: 0 });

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

  const handleSurfaceLayout = (event) => {
    const { width, height } = event.nativeEvent.layout;
    if (width !== surfaceSize.width || height !== surfaceSize.height) {
      setSurfaceSize({ width, height });
    }
  };

  const surfaceColors = {
    border: isDark ? 'rgba(255, 255, 255, 0.24)' : 'rgba(255, 255, 255, 0.82)',
    highlight: isDark ? 'rgba(255, 255, 255, 0.28)' : 'rgba(255, 255, 255, 0.95)',
    tint: isDark ? 'rgba(18, 38, 28, 0.72)' : 'rgba(255, 255, 255, 0.72)',
    blurTint: isDark ? 'rgba(18, 38, 28, 0.22)' : 'rgba(255, 255, 255, 0.16)',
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
  const canUseNativeGlass = checkNativeLiquidGlassAvailable(glassModule);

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
  const skiaRuntime = getSkiaLiquidGlassRuntime();
  const resolvedIntensity = intensity ?? (isDark ? 38 : 42);

  if (blurModule?.BlurView) {
    const NativeBlurView = blurModule.BlurView;
    const SkiaCanvas = skiaRuntime?.Canvas;
    const SkiaFill = skiaRuntime?.Fill;
    const SkiaShader = skiaRuntime?.Shader;
    const canRenderSkiaRim =
      Boolean(SkiaCanvas && SkiaFill && SkiaShader && skiaRuntime?.effect) &&
      surfaceSize.width > 0 &&
      surfaceSize.height > 0;

    return (
      <View
        testID={`${testID}-blur-wrapper`}
        onLayout={handleSurfaceLayout}
        style={[
          styles.base,
          Platform.OS === 'ios' && styles.iosShadow,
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
              backgroundColor: surfaceColors.blurTint,
            },
          ]}
        />
        {canRenderSkiaRim ? (
          <SkiaCanvas
            pointerEvents="none"
            testID={`${testID}-skia-rim`}
            style={StyleSheet.absoluteFillObject}
          >
            <SkiaFill>
              <SkiaShader
                source={skiaRuntime.effect}
                uniforms={{
                  uSize: [surfaceSize.width, surfaceSize.height],
                  uRadius: borderRadius,
                  uIsDark: isDark ? 1 : 0,
                }}
              />
            </SkiaFill>
          </SkiaCanvas>
        ) : (
          <View
            pointerEvents="none"
            style={[
              styles.innerSheen,
              {
                borderTopLeftRadius: borderRadius,
                borderTopRightRadius: borderRadius,
                backgroundColor: isDark
                  ? 'rgba(255, 255, 255, 0.08)'
                  : 'rgba(255, 255, 255, 0.36)',
              },
            ]}
          />
        )}
        {children}
      </View>
    );
  }

  return (
    <View
      testID={`${testID}-fallback`}
      style={[
        styles.base,
        Platform.OS === 'ios' && styles.iosShadow,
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
  iosShadow: {
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.12,
    shadowRadius: 18,
  },
  specularRim: {
    ...StyleSheet.absoluteFillObject,
    borderTopWidth: 1,
  },
  innerSheen: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '44%',
  },
});
