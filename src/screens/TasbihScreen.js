import React, { useMemo, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  Vibration,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { useTheme } from '../context/ThemeContext';
import { useTasbih } from '../context/TasbihContext';
import TasbihBeadTrack, { MATERIAL_PALETTES } from '../components/TasbihBeadTrack';
import {
  DHIKR_PRESETS,
  getDhikrPreset,
  getTasbihProgress,
  isTasbihMilestone,
  TASBIH_MATERIALS,
  TASBIH_TARGET_OPTIONS,
} from '../utils/tasbihCounter';

export default function TasbihScreen() {
  const { theme } = useTheme();
  const {
    count,
    target,
    material,
    orientation,
    dhikrId,
    dailyTotal,
    pocketMode,
    hapticsEnabled,
    increment,
    reset,
    setTarget,
    setMaterial,
    setOrientation,
    setDhikr,
    setPocketMode,
  } = useTasbih();

  const [lastMilestone, setLastMilestone] = useState(null);

  const materialTheme = MATERIAL_PALETTES[material] || MATERIAL_PALETTES['emerald-jade'];
  const activeDhikr = useMemo(() => getDhikrPreset(dhikrId), [dhikrId]);
  const progressInfo = useMemo(() => getTasbihProgress({ count, target }), [count, target]);
  const isAtMilestone = isTasbihMilestone(count, target) && count > 0;
  const progressPercent = Math.round(progressInfo.progress * 100);
  const isVertical = orientation === 'vertical';

  const handleAdvance = () => {
    const result = increment();
    if (result?.milestoneReached) {
      setLastMilestone(result.count);
      if (hapticsEnabled) {
        Vibration.vibrate?.(60);
      }
    } else {
      if (lastMilestone !== null) setLastMilestone(null);
      if (hapticsEnabled) {
        Vibration.vibrate?.(12);
      }
    }
  };

  const handleCycleTarget = () => {
    const currentIndex = TASBIH_TARGET_OPTIONS.indexOf(target);
    const nextIndex = currentIndex >= 0 ? (currentIndex + 1) % TASBIH_TARGET_OPTIONS.length : 0;
    setTarget(TASBIH_TARGET_OPTIONS[nextIndex]);
  };

  const handleToggleOrientation = () => {
    setOrientation(isVertical ? 'horizontal' : 'vertical');
  };

  const handleConfirmReset = () => {
    if (count === 0) return;
    Alert.alert(
      'Reset Tasbih?',
      `This will reset your current count (${count}) back to 0.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reset',
          style: 'destructive',
          onPress: () => {
            setLastMilestone(null);
            reset();
          },
        },
      ]
    );
  };

  const isDark = theme.mode === 'dark';
  const surfaceBg = pocketMode ? '#000000' : theme.background;
  const primaryText = pocketMode ? 'rgba(255,255,255,0.28)' : theme.text;
  const secondaryText = pocketMode ? 'rgba(255,255,255,0.16)' : theme.subText;
  const controlBg = pocketMode ? 'rgba(255,255,255,0.05)' : theme.utilityCardBg;
  const controlBorder = pocketMode ? 'rgba(255,255,255,0.1)' : theme.utilityCardBorder;
  const targetLabel = target === null ? '∞' : String(target);

  const counterRing = (
    <Pressable
      testID="tasbih-tap-area"
      accessibilityRole="button"
      accessibilityLabel={`Tasbih counter. Current count ${count} of ${targetLabel}. Tap to increment.`}
      onPress={handleAdvance}
      style={({ pressed }) => [
        styles.tapArea,
        isVertical && styles.tapAreaVerticalMode,
        pressed && styles.tapAreaPressed,
      ]}
    >
      {pocketMode ? (
        <View
          style={[
            styles.counterRingOuter,
            {
              borderColor: 'rgba(255,255,255,0.12)',
              backgroundColor: '#000000',
            },
          ]}
        >
          <Text testID="tasbih-count" style={[styles.countText, styles.pocketCountText]}>
            {count}
          </Text>
          <Text style={styles.pocketHintText}>OLED Pocket Mode</Text>
        </View>
      ) : (
        <LinearGradient
          colors={theme.prayerCardGradient}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[
            styles.counterRingOuter,
            isVertical && styles.counterRingCompact,
            {
              borderColor: isAtMilestone ? theme.brandLightGreen : materialTheme.ring,
            },
          ]}
        >
          <View
            style={[
              styles.counterRingInner,
              isVertical && styles.counterRingInnerCompact,
            ]}
          >
            <Text style={styles.arabicText} numberOfLines={1}>
              {activeDhikr.arabic}
            </Text>
            <Text
              testID="tasbih-count"
              style={[styles.countText, isVertical && styles.countTextCompact]}
            >
              {count}
            </Text>
            <Text style={styles.progressText}>
              {target === null
                ? 'Unlimited dhikr'
                : progressInfo.complete
                  ? 'Target reached'
                  : `${progressInfo.remaining} remaining · ${progressPercent}%`}
            </Text>
            {isAtMilestone && (
              <View testID="tasbih-milestone-badge" style={styles.milestoneBadge}>
                <Text style={styles.milestoneBadgeText}>
                  Milestone: {lastMilestone || count}
                </Text>
              </View>
            )}
          </View>
        </LinearGradient>
      )}
    </Pressable>
  );

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: surfaceBg }]} edges={['top', 'left', 'right']}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <Text style={[styles.title, { color: primaryText }]}>Tasbih</Text>
            {!pocketMode && (
              <Text
                testID="tasbih-daily-total"
                style={[styles.subtitle, { color: secondaryText }]}
              >
                Today: {dailyTotal}
              </Text>
            )}
          </View>

          <View style={styles.headerPills}>
            {!pocketMode && (
              <TouchableOpacity
                testID="tasbih-orientation-toggle"
                accessibilityRole="button"
                accessibilityLabel={`Orientation: ${orientation}. Tap to switch.`}
                onPress={handleToggleOrientation}
                style={[
                  styles.headerPill,
                  {
                    backgroundColor: theme.utilityCardBg,
                    borderColor: theme.utilityCardBorder,
                  },
                ]}
              >
                <Text style={[styles.headerPillText, { color: theme.utilityCardText }]}>
                  {isVertical ? '↕ Vertical' : '↔ Horizontal'}
                </Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity
              testID="tasbih-target-pill"
              accessibilityRole="button"
              accessibilityLabel={`Target: ${targetLabel}. Tap to change target`}
              onPress={handleCycleTarget}
              style={[
                styles.headerPill,
                {
                  backgroundColor: pocketMode ? 'rgba(255,255,255,0.06)' : theme.utilityCardBg,
                  borderColor: pocketMode ? 'rgba(255,255,255,0.12)' : theme.utilityCardBorder,
                },
              ]}
            >
              <Text
                style={[
                  styles.headerPillText,
                  { color: pocketMode ? 'rgba(255,255,255,0.35)' : theme.utilityCardText },
                ]}
              >
                Target: {targetLabel}
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Dhikr Preset Selector */}
        {!pocketMode && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.dhikrScroll}
            contentContainerStyle={styles.dhikrRow}
            testID="tasbih-dhikr-row"
          >
            {DHIKR_PRESETS.map((preset) => {
              const isSelected = preset.id === activeDhikr.id;
              return (
                <TouchableOpacity
                  key={preset.id}
                  testID={`tasbih-dhikr-${preset.id}`}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
                  onPress={() => setDhikr(preset.id)}
                  style={[
                    styles.dhikrPill,
                    {
                      backgroundColor: isSelected
                        ? isDark
                          ? theme.brandDeepGreen
                          : theme.brandEmerald
                        : theme.card,
                      borderColor: isSelected ? theme.brandLightGreen : theme.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.dhikrPillText,
                      { color: isSelected ? '#FFFFFF' : theme.text },
                    ]}
                  >
                    {preset.transliteration}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        )}

        {/* Main Stage: Horizontal or Vertical Layout */}
        {!pocketMode && isVertical ? (
          <View style={styles.verticalStage} testID="tasbih-vertical-stage">
            <View style={styles.verticalCounterColumn}>{counterRing}</View>
            <TasbihBeadTrack
              count={count}
              material={material}
              orientation="vertical"
              onAdvance={handleAdvance}
              isDark={isDark}
            />
          </View>
        ) : (
          <View style={styles.horizontalStage}>
            {!pocketMode && (
              <TasbihBeadTrack
                count={count}
                material={material}
                orientation="horizontal"
                onAdvance={handleAdvance}
                isDark={isDark}
              />
            )}
            {counterRing}
          </View>
        )}

        {/* Bottom Controls */}
        <View style={styles.controlsSection}>
          {/* Material Selector Pills */}
          {!pocketMode && (
            <View style={styles.materialRow} testID="tasbih-material-row">
              {TASBIH_MATERIALS.map((item) => {
                const itemTheme = MATERIAL_PALETTES[item];
                const isSelected = material === item;
                return (
                  <TouchableOpacity
                    key={item}
                    testID={`tasbih-material-${item}`}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isSelected }}
                    onPress={() => setMaterial(item)}
                    style={[
                      styles.materialPill,
                      {
                        backgroundColor: isSelected
                          ? isDark
                            ? theme.brandDeepGreen
                            : theme.brandEmerald
                          : theme.utilityCardBg,
                        borderColor: isSelected
                          ? theme.brandLightGreen
                          : theme.utilityCardBorder,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.materialDot,
                        { backgroundColor: itemTheme.swatch },
                      ]}
                    />
                    <Text
                      style={[
                        styles.materialPillText,
                        {
                          color: isSelected
                            ? '#FFFFFF'
                            : theme.utilityCardText,
                        },
                      ]}
                    >
                      {itemTheme.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}

          {/* Action Row: Pocket Mode + Safe Reset */}
          <View style={styles.actionRow}>
            <TouchableOpacity
              testID="tasbih-pocket-toggle"
              accessibilityRole="switch"
              accessibilityState={{ checked: pocketMode }}
              onPress={() => setPocketMode(!pocketMode)}
              style={[
                styles.actionButton,
                styles.pocketButton,
                {
                  backgroundColor: pocketMode ? 'rgba(255,255,255,0.08)' : controlBg,
                  borderColor: pocketMode ? 'rgba(255,255,255,0.2)' : controlBorder,
                },
              ]}
            >
              <Text
                style={[
                  styles.actionButtonText,
                  {
                    color: pocketMode
                      ? 'rgba(255,255,255,0.55)'
                      : isDark
                        ? theme.text
                        : theme.brandForestInk,
                  },
                ]}
              >
                {pocketMode ? 'Exit Pocket Mode' : 'OLED Pocket Mode'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              testID="tasbih-reset-button"
              accessibilityRole="button"
              accessibilityLabel="Reset Tasbih count"
              onPress={handleConfirmReset}
              disabled={count === 0}
              style={[
                styles.actionButton,
                styles.resetButton,
                {
                  backgroundColor: pocketMode ? 'rgba(255,255,255,0.04)' : theme.card,
                  borderColor: pocketMode ? 'rgba(255,255,255,0.12)' : theme.border,
                  opacity: count === 0 ? 0.45 : 1,
                },
              ]}
            >
              <Text
                style={[
                  styles.actionButtonText,
                  {
                    color: pocketMode ? 'rgba(255,255,255,0.35)' : theme.danger,
                  },
                ]}
              >
                Reset
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 124,
    justifyContent: 'space-between',
    gap: 14,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  headerLeft: {
    flexShrink: 1,
  },
  headerPills: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    fontFamily: 'Unbounded-Bold',
    fontSize: 22,
    letterSpacing: -0.4,
  },
  subtitle: {
    fontFamily: 'Syne-Bold',
    fontSize: 12,
    marginTop: 2,
  },
  headerPill: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  headerPillText: {
    fontFamily: 'Syne-Bold',
    fontSize: 11,
  },
  dhikrScroll: {
    flexGrow: 0,
    flexShrink: 0,
  },
  dhikrRow: {
    gap: 8,
    paddingVertical: 2,
    alignItems: 'center',
  },
  dhikrPill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
  },
  dhikrPillText: {
    fontFamily: 'Syne-Bold',
    fontSize: 12,
  },
  horizontalStage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  verticalStage: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  verticalCounterColumn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tapArea: {
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 4,
  },
  tapAreaVerticalMode: {
    marginVertical: 0,
  },
  tapAreaPressed: {
    transform: [{ scale: 0.98 }],
    opacity: 0.95,
  },
  counterRingOuter: {
    width: 244,
    height: 244,
    borderRadius: 122,
    borderWidth: 5,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#0B2E20',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.2,
    shadowRadius: 18,
    elevation: 6,
  },
  counterRingCompact: {
    width: 212,
    height: 212,
    borderRadius: 106,
  },
  counterRingInner: {
    width: 216,
    height: 216,
    borderRadius: 108,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  counterRingInnerCompact: {
    width: 186,
    height: 186,
    borderRadius: 93,
  },
  arabicText: {
    fontSize: 18,
    color: 'rgba(255,255,255,0.92)',
    marginBottom: 2,
    textAlign: 'center',
  },
  countText: {
    fontFamily: 'Unbounded-Bold',
    fontSize: 58,
    color: '#FFFFFF',
    lineHeight: 66,
    fontVariant: ['tabular-nums'],
  },
  countTextCompact: {
    fontSize: 48,
    lineHeight: 56,
  },
  pocketCountText: {
    color: 'rgba(255,255,255,0.22)',
  },
  pocketHintText: {
    fontFamily: 'Syne-Bold',
    fontSize: 12,
    color: 'rgba(255,255,255,0.16)',
    marginTop: 8,
  },
  progressText: {
    fontFamily: 'Syne-Bold',
    fontSize: 11,
    color: 'rgba(255,255,255,0.86)',
    marginTop: 4,
    textAlign: 'center',
  },
  milestoneBadge: {
    marginTop: 8,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(11, 46, 32, 0.35)',
    borderWidth: 1,
    borderColor: 'rgba(157, 209, 161, 0.65)',
  },
  milestoneBadgeText: {
    fontFamily: 'Syne-Bold',
    fontSize: 10,
    color: '#E6F7E8',
  },
  controlsSection: {
    gap: 12,
  },
  materialRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  materialPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: 14,
    borderWidth: 1,
  },
  materialDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  materialPillText: {
    fontFamily: 'Syne-Bold',
    fontSize: 11,
  },
  actionRow: {
    flexDirection: 'row',
    gap: 10,
  },
  actionButton: {
    paddingVertical: 14,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pocketButton: {
    flex: 1.5,
  },
  resetButton: {
    flex: 1,
  },
  actionButtonText: {
    fontFamily: 'Syne-Bold',
    fontSize: 13,
  },
});
