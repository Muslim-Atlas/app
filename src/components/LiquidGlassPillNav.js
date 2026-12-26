import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeContext';
import LiquidGlassSurface from './LiquidGlassSurface';

const VISIBLE_TAB_NAMES = ['Home', 'Map', 'Settings', 'Profile'];

function getTabIcon(routeName, focused) {
  if (routeName === 'Home') {
    return focused ? 'home' : 'home-outline';
  }
  if (routeName === 'Map') {
    return focused ? 'map' : 'map-outline';
  }
  if (routeName === 'Settings' || routeName === 'Profile') {
    return focused ? 'settings' : 'settings-outline';
  }
  return focused ? 'ellipse' : 'ellipse-outline';
}

export default function LiquidGlassPillNav({ state, descriptors, navigation }) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const isDark = theme.mode === 'dark';

  const visibleRoutes = useMemo(
    () =>
      state.routes.filter((route) => {
        if (!VISIBLE_TAB_NAMES.includes(route.name)) return false;
        const options = descriptors[route.key]?.options;
        return options?.tabBarItemStyle?.display !== 'none';
      }),
    [state.routes, descriptors]
  );

  const activeRouteKey = state.routes[state.index]?.key;
  const activeRouteOptions = descriptors[activeRouteKey]?.options;
  const activeVisibleIndex = visibleRoutes.findIndex((route) => route.key === activeRouteKey);

  const [trackWidth, setTrackWidth] = useState(0);
  const translateX = useRef(new Animated.Value(0)).current;
  const tabCount = Math.max(visibleRoutes.length, 1);
  const tabWidth = trackWidth > 0 ? trackWidth / tabCount : 0;

  useEffect(() => {
    if (tabWidth <= 0 || activeVisibleIndex < 0) return;
    Animated.spring(translateX, {
      toValue: activeVisibleIndex * tabWidth,
      useNativeDriver: true,
      damping: 18,
      stiffness: 220,
      mass: 0.9,
    }).start();
  }, [activeVisibleIndex, tabWidth, translateX]);

  if (activeRouteOptions?.tabBarStyle?.display === 'none') {
    return null;
  }

  const handleLayout = (event) => {
    const width = event.nativeEvent.layout.width;
    if (width !== trackWidth) {
      setTrackWidth(width);
    }
  };

  const bottomOffset = Math.max(insets.bottom, 12);
  const activePillBg = isDark
    ? 'rgba(16, 185, 129, 0.22)'
    : 'rgba(5, 150, 105, 0.14)';
  const activePillBorder = isDark
    ? 'rgba(16, 185, 129, 0.42)'
    : 'rgba(5, 150, 105, 0.28)';

  return (
    <View
      pointerEvents="box-none"
      style={[styles.outerContainer, { bottom: bottomOffset }]}
    >
      <LiquidGlassSurface
        testID="liquid-glass-nav-pill"
        borderRadius={34}
        interactive
        style={styles.pillContainer}
      >
        <View
          accessibilityRole="tablist"
          onLayout={handleLayout}
          style={styles.tabRow}
        >
          {tabWidth > 0 && activeVisibleIndex >= 0 && (
            <Animated.View
              pointerEvents="none"
              testID="liquid-glass-active-pill"
              style={[
                styles.activeIndicator,
                {
                  width: tabWidth,
                  backgroundColor: activePillBg,
                  borderColor: activePillBorder,
                  transform: [{ translateX }],
                },
              ]}
            />
          )}

          {visibleRoutes.map((route) => {
            const { options } = descriptors[route.key] || {};
            const isFocused = activeRouteKey === route.key;
            const label =
              options?.tabBarLabel !== undefined
                ? options.tabBarLabel
                : options?.title !== undefined
                ? options.title
                : route.name;

            const color = isFocused ? theme.primary : theme.subText;
            const iconName = getTabIcon(route.name, isFocused);

            const onPress = () => {
              const event = navigation.emit({
                type: 'tabPress',
                target: route.key,
                canPreventDefault: true,
              });

              if (!isFocused && !event.defaultPrevented) {
                navigation.navigate(route.name);
              }
            };

            const onLongPress = () => {
              navigation.emit({
                type: 'tabLongPress',
                target: route.key,
              });
            };

            return (
              <Pressable
                key={route.key}
                testID={`tab-${route.name.toLowerCase()}`}
                accessibilityRole="tab"
                accessibilityState={{ selected: isFocused }}
                accessibilityLabel={options?.tabBarAccessibilityLabel || String(label)}
                onPress={onPress}
                onLongPress={onLongPress}
                style={({ pressed }) => [
                  styles.tabButton,
                  pressed && styles.tabButtonPressed,
                ]}
              >
                <Ionicons name={iconName} size={20} color={color} />
                <Text
                  numberOfLines={1}
                  style={[
                    styles.tabLabel,
                    { color, fontWeight: isFocused ? '700' : '500' },
                  ]}
                >
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </LiquidGlassSurface>
    </View>
  );
}

const styles = StyleSheet.create({
  outerContainer: {
    position: 'absolute',
    left: 20,
    right: 20,
    alignItems: 'center',
  },
  pillContainer: {
    width: '100%',
    maxWidth: 420,
    padding: 6,
  },
  tabRow: {
    flexDirection: 'row',
    alignItems: 'center',
    position: 'relative',
  },
  activeIndicator: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    borderRadius: 28,
    borderWidth: StyleSheet.hairlineWidth,
  },
  tabButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 28,
    gap: 2,
  },
  tabButtonPressed: {
    opacity: 0.78,
  },
  tabLabel: {
    fontSize: 11,
    fontFamily: 'Syne-Regular',
  },
});
