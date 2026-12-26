import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeContext';
import { getCuisineCategory } from '../utils/cuisineHelper';

const LIGHT_BG = '#FFEDD5';
const LIGHT_TEXT = '#9A3412';
const DARK_BG = 'rgba(234,88,12,0.22)';
const DARK_TEXT = '#FED7AA';

const CuisineBadge = React.memo(function CuisineBadge({
  place,
  compact = false,
  style,
}) {
  const { theme } = useTheme();
  const isDark = theme?.mode === 'dark';
  const label = getCuisineCategory(place);
  const backgroundColor = isDark ? DARK_BG : LIGHT_BG;
  const color = isDark ? DARK_TEXT : LIGHT_TEXT;

  return (
    <View
      testID="cuisine-badge"
      style={[
        styles.badge,
        compact && styles.badgeCompact,
        { backgroundColor },
        style,
      ]}
    >
      <MaterialCommunityIcons
        name="silverware-fork-knife"
        size={compact ? 10 : 12}
        color={color}
      />
      <Text
        style={[
          styles.label,
          compact && styles.labelCompact,
          { color },
        ]}
        numberOfLines={1}
      >
        {label}
      </Text>
    </View>
  );
});

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    gap: 5,
  },
  badgeCompact: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    gap: 3,
  },
  label: {
    fontSize: 12,
    fontFamily: 'Syne-Bold',
  },
  labelCompact: {
    fontSize: 10,
  },
});

export default CuisineBadge;
