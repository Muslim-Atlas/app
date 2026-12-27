import React, { useMemo, useState } from 'react';
import {
  Alert,
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  Vibration,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeContext';
import { useTasbih } from '../context/TasbihContext';
import TasbihBeadTrack, {
  MATERIAL_PALETTES,
  MATERIAL_TEXTURES,
} from '../components/TasbihBeadTrack';
import {
  DHIKR_PRESETS,
  getDhikrPreset,
  TASBIH_MATERIALS,
} from '../utils/tasbihCounter';

function getStitchColors(isDark) {
  if (isDark) {
    return {
      surface: '#111315',
      containerLow: '#191C1F',
      container: '#191C1F',
      containerElevated: '#23272B',
      border: '#2A2F35',
      ink: '#FAF9F6',
      muted: '#A4ABA5',
      primary: '#55BF83',
      activeDot: '#55BF83',
      sageBg: 'rgba(85, 191, 131, 0.15)',
      sageBorder: 'rgba(85, 191, 131, 0.4)',
      activeBorder: '#55BF83',
      onSage: '#FAF9F6',
      sheetBg: '#191C1F',
      rowBg: '#111315',
      closeBg: '#23272B',
      backdrop: 'rgba(0, 0, 0, 0.62)',
      swatchBorder: 'rgba(255, 255, 255, 0.2)',
    };
  }
  return {
    surface: '#FAF9F6',
    containerLow: '#FFFFFF',
    container: '#F2F0EB',
    containerElevated: '#FFFFFF',
    border: '#E2E6E2',
    ink: '#111315',
    muted: '#3E4A41',
    primary: '#0E6B4E',
    activeDot: '#0E8953',
    sageBg: '#D8EDD9',
    sageBorder: '#C2E1C5',
    activeBorder: '#0E6B4E',
    onSage: '#0B2E20',
    sheetBg: '#FFFFFF',
    rowBg: '#FAF9F6',
    closeBg: '#FAF9F6',
    backdrop: 'rgba(17, 19, 21, 0.40)',
    swatchBorder: 'rgba(17, 19, 21, 0.2)',
  };
}

export default function TasbihScreen() {
  const { theme } = useTheme();
  const {
    count,
    target,
    material,
    orientation,
    dhikrId,
    hapticsEnabled,
    increment,
    reset,
    setMaterial,
    setOrientation,
    setDhikr,
    setTarget,
  } = useTasbih();

  const [dhikrModalVisible, setDhikrModalVisible] = useState(false);
  const [customTargetInput, setCustomTargetInput] = useState('');

  const isDark = theme.mode === 'dark';
  const colors = useMemo(() => getStitchColors(isDark), [isDark]);
  const activeDhikr = useMemo(() => getDhikrPreset(dhikrId), [dhikrId]);
  const isVertical = orientation === 'vertical';
  const isAtLimit = target !== null && count >= target;
  const targetLabel = target === null ? '∞' : String(target);

  const handleAdvance = () => {
    const result = increment();
    if (result?.limitReached) return;
    if (hapticsEnabled) {
      Vibration.vibrate?.(result?.milestoneReached ? 60 : 12);
    }
  };

  const handleToggleOrientation = () => {
    setOrientation(isVertical ? 'horizontal' : 'vertical');
  };

  const handleSelectDhikr = (presetId) => {
    setDhikr(presetId);
    setDhikrModalVisible(false);
  };

  const handleApplyCustomTarget = () => {
    const parsed = parseInt(customTargetInput.trim(), 10);
    if (!Number.isFinite(parsed) || parsed < 1 || parsed > 9999) {
      return;
    }
    setTarget(parsed);
    setCustomTargetInput('');
    setDhikrModalVisible(false);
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
          onPress: () => reset(),
        },
      ]
    );
  };

  const statusPillText = `${activeDhikr.transliteration} · Tap to change`;

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: colors.surface }]}
      edges={['top', 'left', 'right']}
    >
      <View style={styles.screenContainer}>
        {/* Top Editorial Header & Orientation / Voice Controls */}
        <View style={styles.header}>
          <View style={styles.headerTitleCol}>
            <Text style={[styles.title, { color: colors.ink }]}>Tasbih</Text>
          </View>

          <View style={styles.headerControls}>
            <TouchableOpacity
              testID="tasbih-orientation-toggle"
              accessibilityRole="button"
              accessibilityLabel={`Orientation: ${isVertical ? 'Vertical' : 'Horizontal'}. Tap to switch.`}
              onPress={handleToggleOrientation}
              style={[
                styles.headerPill,
                {
                  backgroundColor: colors.containerLow,
                  borderColor: colors.border,
                },
              ]}
            >
              <Ionicons
                name={isVertical ? 'swap-vertical' : 'swap-horizontal'}
                size={14}
                color={colors.primary}
              />
              <Text style={[styles.headerPillText, { color: colors.ink }]}>
                {isVertical ? 'Vertical' : 'Horizontal'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Centered Arabic Dhikr, Status Pill & Typographic Counter */}
        <View style={styles.readoutSection}>
          <Pressable
            testID="tasbih-dhikr-trigger"
            accessibilityRole="button"
            accessibilityLabel={`Current dhikr ${activeDhikr.transliteration}. Tap to choose dhikr.`}
            onPress={() => setDhikrModalVisible(true)}
            style={styles.dhikrTrigger}
          >
            <Text
              testID="tasbih-arabic-phrase"
              style={[styles.arabicPhrase, { color: colors.primary }]}
            >
              {activeDhikr.arabic}
            </Text>
          </Pressable>

          <TouchableOpacity
            testID="tasbih-status-pill"
            accessibilityRole="button"
            accessibilityLabel={`${statusPillText}. Tap to change dhikr.`}
            onPress={() => setDhikrModalVisible(true)}
            style={[
              styles.statusPill,
              {
                backgroundColor: colors.container,
                borderColor: colors.border,
              },
            ]}
          >
            <Text style={[styles.statusPillText, { color: colors.muted }]}>
              {statusPillText}
            </Text>
            <Ionicons name="chevron-down" size={14} color={colors.muted} />
          </TouchableOpacity>

          <View style={styles.counterRow}>
            <Text testID="tasbih-count" style={[styles.countValue, { color: colors.ink }]}>
              {count}
            </Text>
            <TouchableOpacity
              testID="tasbih-target-trigger"
              accessibilityRole="button"
              accessibilityLabel={`Target ${targetLabel}. Tap to change target count.`}
              onPress={() => setDhikrModalVisible(true)}
            >
              <Text testID="tasbih-target-readout" style={[styles.countTarget, { color: colors.muted }]}>
                / {targetLabel}
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Hero Centerpiece: Edge-to-Edge Curved Tasbih Strand */}
        <View
          testID={isVertical ? 'tasbih-vertical-stage' : 'tasbih-horizontal-stage'}
          style={styles.heroStage}
        >
          <TasbihBeadTrack
            count={count}
            material={material}
            orientation={orientation}
            onAdvance={handleAdvance}
            isDark={isDark}
            isAtLimit={isAtLimit}
          />
        </View>

        {/* Bottom 5-Column Bead Style Picker */}
        <View style={styles.materialSection}>
          <View style={styles.materialHeader}>
            <Text style={[styles.materialHeaderTitle, { color: colors.muted }]}>
              Bead Style
            </Text>
            <TouchableOpacity
              testID="tasbih-reset-button"
              accessibilityRole="button"
              accessibilityLabel="Reset Tasbih count"
              onPress={handleConfirmReset}
              hitSlop={{ top: 8, bottom: 8, left: 10, right: 10 }}
            >
              <Text style={[styles.resetText, { color: colors.primary }]}>Reset</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.materialGrid} testID="tasbih-material-row">
            {TASBIH_MATERIALS.map((item) => {
              const itemPalette = MATERIAL_PALETTES[item];
              const isSelected = material === item;
              return (
                <TouchableOpacity
                  key={item}
                  testID={`tasbih-material-${item}`}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
                  onPress={() => setMaterial(item)}
                  style={[
                    styles.materialCard,
                    {
                      backgroundColor: isSelected ? colors.sageBg : colors.containerLow,
                      borderColor: isSelected ? colors.activeBorder : colors.border,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.materialSwatch,
                      { borderColor: colors.swatchBorder },
                    ]}
                  >
                    <Image
                      source={MATERIAL_TEXTURES[item]}
                      style={StyleSheet.absoluteFill}
                      resizeMode="cover"
                    />
                    <View style={styles.swatchGlint} />
                  </View>
                  <Text
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.8}
                    style={[
                      styles.materialLabel,
                      {
                        fontFamily: isSelected ? 'Syne-Bold' : 'Syne-Regular',
                        color: isSelected ? colors.onSage : colors.muted,
                      },
                    ]}
                  >
                    {itemPalette.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      </View>

      {/* Select Dhikr Bottom Sheet Modal (1:1 Stitch TasbihDhikrPicker) */}
      <Modal
        visible={dhikrModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setDhikrModalVisible(false)}
      >
        <View style={[styles.modalBackdrop, { backgroundColor: colors.backdrop }]}>
          <Pressable
            testID="tasbih-dhikr-backdrop"
            style={StyleSheet.absoluteFill}
            onPress={() => setDhikrModalVisible(false)}
          />
          <View
            testID="tasbih-dhikr-modal"
            style={[
              styles.sheetContainer,
              {
                backgroundColor: colors.sheetBg,
                borderTopColor: colors.border,
              },
            ]}
          >
            <View style={[styles.sheetHandle, { backgroundColor: colors.border }]} />

            <View style={styles.sheetHeader}>
              <View>
                <Text style={[styles.sheetTitle, { color: colors.ink }]}>Select Dhikr</Text>
                <Text style={[styles.sheetSubtitle, { color: colors.muted }]}>
                  Choose phrase &amp; target count
                </Text>
              </View>
              <TouchableOpacity
                testID="tasbih-dhikr-close"
                accessibilityRole="button"
                accessibilityLabel="Close dhikr menu"
                onPress={() => setDhikrModalVisible(false)}
                style={[styles.sheetCloseBtn, { backgroundColor: colors.closeBg }]}
              >
                <Ionicons name="close" size={18} color={colors.muted} />
              </TouchableOpacity>
            </View>

            <View style={styles.dhikrList}>
              {DHIKR_PRESETS.map((preset) => {
                const isSelected = preset.id === activeDhikr.id;
                return (
                  <TouchableOpacity
                    key={preset.id}
                    testID={`tasbih-dhikr-option-${preset.id}`}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isSelected }}
                    onPress={() => handleSelectDhikr(preset.id)}
                    style={[
                      styles.dhikrRow,
                      {
                        backgroundColor: isSelected ? colors.sageBg : colors.rowBg,
                        borderColor: isSelected ? colors.activeBorder : colors.border,
                      },
                    ]}
                  >
                    <View style={styles.dhikrRowLeft}>
                      <Text
                        style={[
                          styles.dhikrRowTitle,
                          { color: isSelected ? colors.onSage : colors.ink },
                        ]}
                      >
                        {preset.transliteration}
                      </Text>
                      <Text
                        style={[
                          styles.dhikrRowTarget,
                          { color: isSelected ? colors.primary : colors.muted },
                        ]}
                      >
                        Target · {preset.defaultTarget} beads
                      </Text>
                    </View>

                    <Text
                      style={[
                        styles.dhikrRowArabic,
                        { color: isSelected ? colors.primary : colors.ink },
                      ]}
                    >
                      {preset.arabic}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <View
              style={[
                styles.customTargetCard,
                {
                  backgroundColor: colors.rowBg,
                  borderColor: colors.border,
                },
              ]}
            >
              <Text style={[styles.customTargetLabel, { color: colors.ink }]}>
                Custom Target
              </Text>
              <View style={styles.customTargetControls}>
                <TextInput
                  testID="tasbih-custom-target-input"
                  value={customTargetInput}
                  onChangeText={setCustomTargetInput}
                  placeholder={target === null ? 'e.g. 99' : String(target)}
                  placeholderTextColor={colors.muted}
                  keyboardType="number-pad"
                  maxLength={4}
                  style={[
                    styles.customTargetInput,
                    {
                      color: colors.ink,
                      borderColor: colors.border,
                      backgroundColor: colors.sheetBg,
                    },
                  ]}
                />
                <TouchableOpacity
                  testID="tasbih-custom-target-apply"
                  accessibilityRole="button"
                  accessibilityLabel="Apply custom target count"
                  onPress={handleApplyCustomTarget}
                  style={[
                    styles.customTargetApplyBtn,
                    { backgroundColor: colors.primary },
                  ]}
                >
                  <Text style={styles.customTargetApplyText}>Apply</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  screenContainer: {
    flex: 1,
    justifyContent: 'space-between',
    paddingTop: 12,
    paddingBottom: 112,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 20,
  },
  headerTitleCol: {
    gap: 3,
    flexShrink: 1,
  },
  title: {
    fontFamily: 'Unbounded-Bold',
    fontSize: 20,
    lineHeight: 24,
    letterSpacing: -0.2,
  },
  subtitle: {
    fontFamily: 'Syne-Bold',
    fontSize: 12,
    lineHeight: 15,
    letterSpacing: 0.2,
  },
  headerControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  headerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  headerPillText: {
    fontFamily: 'Syne-Bold',
    fontSize: 11.5,
    lineHeight: 14,
  },
  readoutSection: {
    alignItems: 'center',
    gap: 6,
    marginTop: 6,
    paddingHorizontal: 20,
  },
  dhikrTrigger: {
    paddingHorizontal: 12,
    paddingVertical: 2,
  },
  arabicPhrase: {
    fontSize: 30,
    fontWeight: '700',
    lineHeight: 46,
    textAlign: 'center',
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  statusPillText: {
    fontFamily: 'Syne-Bold',
    fontSize: 11.5,
    lineHeight: 14,
  },
  counterRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
    marginTop: 4,
  },
  countValue: {
    fontFamily: 'Unbounded-Bold',
    fontSize: 38,
    lineHeight: 44,
    letterSpacing: -0.5,
    fontVariant: ['tabular-nums'],
  },
  countTarget: {
    fontFamily: 'Unbounded-Bold',
    fontSize: 18,
    lineHeight: 24,
    fontVariant: ['tabular-nums'],
  },
  heroStage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  materialSection: {
    gap: 8,
    paddingHorizontal: 20,
  },
  materialHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  materialHeaderTitle: {
    fontFamily: 'Syne-Bold',
    fontSize: 12,
    lineHeight: 16,
  },
  resetText: {
    fontFamily: 'Syne-Bold',
    fontSize: 12,
    lineHeight: 16,
  },
  materialGrid: {
    flexDirection: 'row',
    gap: 6,
  },
  materialCard: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 1,
    paddingVertical: 8,
    paddingHorizontal: 3,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  materialSwatch: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1,
    position: 'relative',
    overflow: 'hidden',
  },
  swatchGlint: {
    position: 'absolute',
    width: 5,
    height: 5,
    borderRadius: 2.5,
    top: 2.5,
    left: 3,
    backgroundColor: 'rgba(255, 255, 255, 0.55)',
  },
  materialLabel: {
    fontSize: 11,
    lineHeight: 14,
    textAlign: 'center',
  },
  modalBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheetContainer: {
    width: '100%',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderTopWidth: 1,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 28,
    gap: 12,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: -8 },
    shadowOpacity: 0.16,
    shadowRadius: 20,
    elevation: 16,
  },
  sheetHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sheetTitle: {
    fontFamily: 'Unbounded-Bold',
    fontSize: 18,
    lineHeight: 24,
  },
  sheetSubtitle: {
    fontFamily: 'Syne-Regular',
    fontSize: 12,
    lineHeight: 16,
    marginTop: 2,
  },
  sheetCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dhikrList: {
    gap: 8,
  },
  dhikrRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 11,
    gap: 12,
  },
  dhikrRowLeft: {
    gap: 2,
    flexShrink: 1,
  },
  dhikrRowTitle: {
    fontFamily: 'Syne-Bold',
    fontSize: 13.5,
    lineHeight: 18,
  },
  dhikrRowTarget: {
    fontFamily: 'Syne-Bold',
    fontSize: 11.5,
    lineHeight: 15,
  },
  dhikrRowArabic: {
    fontSize: 18,
    fontWeight: '700',
    lineHeight: 26,
    textAlign: 'right',
  },
  customTargetCard: {
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 11,
    gap: 8,
    marginTop: 4,
  },
  customTargetLabel: {
    fontFamily: 'Syne-Bold',
    fontSize: 12.5,
    lineHeight: 16,
  },
  customTargetControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  customTargetInput: {
    flex: 1,
    height: 38,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontFamily: 'Unbounded-Bold',
    fontSize: 14,
    fontVariant: ['tabular-nums'],
  },
  customTargetApplyBtn: {
    height: 38,
    paddingHorizontal: 16,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  customTargetApplyText: {
    fontFamily: 'Syne-Bold',
    fontSize: 13,
    color: '#FFFFFF',
  },
});
