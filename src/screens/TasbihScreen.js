import React, { useMemo, useState } from 'react';
import {
  Alert,
  Pressable,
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
import {
  getTasbihProgress,
  isTasbihMilestone,
  TASBIH_MATERIALS,
} from '../utils/tasbihCounter';

const TARGET_OPTIONS = [33, 66, 99, 100];
const BEAD_COUNT = 11;

const MATERIAL_THEMES = {
  'emerald-jade': {
    label: 'Emerald',
    active: '#0E8953',
    activeRim: '#9DD1A1',
    idle: 'rgba(14, 137, 83, 0.24)',
    cord: 'rgba(14, 137, 83, 0.35)',
    ring: '#0E8953',
  },
  'olive-wood': {
    label: 'Olive',
    active: '#8A6F3A',
    activeRim: '#D8C398',
    idle: 'rgba(138, 111, 58, 0.24)',
    cord: 'rgba(138, 111, 58, 0.35)',
    ring: '#8A6F3A',
  },
  'mother-of-pearl': {
    label: 'Pearl',
    active: '#D9E2EC',
    activeRim: '#FFFFFF',
    idle: 'rgba(217, 226, 236, 0.28)',
    cord: 'rgba(217, 226, 236, 0.4)',
    ring: '#B8C6D6',
  },
  'matte-obsidian': {
    label: 'Obsidian',
    active: '#334155',
    activeRim: '#94A3B8',
    idle: 'rgba(51, 65, 85, 0.32)',
    cord: 'rgba(100, 116, 139, 0.35)',
    ring: '#475569',
  },
};

const getBeadOffsetY = (index) => {
  const center = (BEAD_COUNT - 1) / 2;
  const distance = Math.abs(index - center) / center;
  return Math.round(distance * distance * 22);
};

export default function TasbihScreen() {
  const { theme } = useTheme();
  const {
    count,
    target,
    material,
    pocketMode,
    hapticsEnabled,
    increment,
    reset,
    setTarget,
    setMaterial,
    setPocketMode,
  } = useTasbih();

  const [lastMilestone, setLastMilestone] = useState(null);

  const materialTheme = MATERIAL_THEMES[material] || MATERIAL_THEMES['emerald-jade'];
  const progressInfo = useMemo(() => getTasbihProgress({ count, target }), [count, target]);
  const isAtMilestone = isTasbihMilestone(count, target) && count > 0;
  const filledBeads = Math.round(progressInfo.progress * BEAD_COUNT);
  const progressPercent = Math.round(progressInfo.progress * 100);

  const handleTap = () => {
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
    const currentIndex = TARGET_OPTIONS.indexOf(target);
    const nextTarget = TARGET_OPTIONS[(currentIndex + 1) % TARGET_OPTIONS.length];
    setTarget(nextTarget);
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

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: surfaceBg }]} edges={['top', 'left', 'right']}>
      <View style={styles.container}>
        {/* Header */}
        <View style={styles.header}>
          <View>
            <Text style={[styles.title, { color: primaryText }]}>Tasbih</Text>
            {!pocketMode && (
              <Text style={[styles.subtitle, { color: secondaryText }]}>
                Tap anywhere on the ring to count
              </Text>
            )}
          </View>

          <TouchableOpacity
            testID="tasbih-target-pill"
            accessibilityRole="button"
            accessibilityLabel={`Target: ${target}. Tap to change target`}
            onPress={handleCycleTarget}
            style={[
              styles.targetPill,
              {
                backgroundColor: pocketMode ? 'rgba(255,255,255,0.06)' : theme.utilityCardBg,
                borderColor: pocketMode ? 'rgba(255,255,255,0.12)' : theme.utilityCardBorder,
              },
            ]}
          >
            <Text
              style={[
                styles.targetPillText,
                { color: pocketMode ? 'rgba(255,255,255,0.35)' : theme.utilityCardText },
              ]}
            >
              Target: {target}
            </Text>
          </TouchableOpacity>
        </View>

        {/* Bead Arc Row */}
        {!pocketMode && (
          <View style={styles.beadArcSection} testID="tasbih-bead-arc">
            <View style={[styles.beadCord, { borderColor: materialTheme.cord }]} />
            <View style={styles.beadRow}>
              {Array.from({ length: BEAD_COUNT }).map((_, index) => {
                const isFilled = index < filledBeads;
                const isCurrent = index === filledBeads - 1 && filledBeads > 0;
                return (
                  <View
                    key={index}
                    style={[
                      styles.bead,
                      {
                        transform: [{ translateY: getBeadOffsetY(index) }],
                        backgroundColor: isFilled ? materialTheme.active : materialTheme.idle,
                        borderColor: isCurrent ? materialTheme.activeRim : 'transparent',
                        borderWidth: isCurrent ? 2 : 0,
                      },
                      isCurrent && styles.currentBead,
                    ]}
                  />
                );
              })}
            </View>
          </View>
        )}

        {/* Large Tap-Anywhere Counter Ring */}
        <Pressable
          testID="tasbih-tap-area"
          accessibilityRole="button"
          accessibilityLabel={`Tasbih counter. Current count ${count} of ${target}. Tap to increment.`}
          onPress={handleTap}
          style={({ pressed }) => [
            styles.tapArea,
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
                {
                  borderColor: isAtMilestone ? theme.brandLightGreen : materialTheme.ring,
                },
              ]}
            >
              <View style={styles.counterRingInner}>
                <Text testID="tasbih-count" style={styles.countText}>
                  {count}
                </Text>
                <Text style={styles.progressText}>
                  {progressInfo.complete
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

        {/* Bottom Controls */}
        <View style={styles.controlsSection}>
          {/* Material Selector Pills */}
          {!pocketMode && (
            <View style={styles.materialRow} testID="tasbih-material-row">
              {TASBIH_MATERIALS.map((item) => {
                const itemTheme = MATERIAL_THEMES[item];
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
                        { backgroundColor: itemTheme.active },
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
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  container: {
    flex: 1,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 24,
    justifyContent: 'space-between',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    fontFamily: 'Unbounded-Bold',
    fontSize: 24,
    letterSpacing: -0.4,
  },
  subtitle: {
    fontFamily: 'Syne-Bold',
    fontSize: 12,
    marginTop: 4,
  },
  targetPill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
  },
  targetPillText: {
    fontFamily: 'Syne-Bold',
    fontSize: 12,
  },
  beadArcSection: {
    height: 60,
    justifyContent: 'center',
    position: 'relative',
    marginTop: 8,
  },
  beadCord: {
    position: 'absolute',
    left: 16,
    right: 16,
    top: 28,
    borderTopWidth: 2,
    borderRadius: 999,
  },
  beadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
  },
  bead: {
    width: 18,
    height: 18,
    borderRadius: 9,
  },
  currentBead: {
    width: 22,
    height: 22,
    borderRadius: 11,
  },
  tapArea: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 12,
  },
  tapAreaPressed: {
    transform: [{ scale: 0.98 }],
    opacity: 0.95,
  },
  counterRingOuter: {
    width: 256,
    height: 256,
    borderRadius: 128,
    borderWidth: 5,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#0B2E20',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.2,
    shadowRadius: 18,
    elevation: 6,
  },
  counterRingInner: {
    width: 228,
    height: 228,
    borderRadius: 114,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  countText: {
    fontFamily: 'Unbounded-Bold',
    fontSize: 64,
    color: '#FFFFFF',
    lineHeight: 74,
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
    fontSize: 12,
    color: 'rgba(255,255,255,0.86)',
    marginTop: 6,
    textAlign: 'center',
  },
  milestoneBadge: {
    marginTop: 12,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(11, 46, 32, 0.35)',
    borderWidth: 1,
    borderColor: 'rgba(157, 209, 161, 0.65)',
  },
  milestoneBadgeText: {
    fontFamily: 'Syne-Bold',
    fontSize: 11,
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
