import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeContext';
import { useTasbih } from '../context/TasbihContext';
import TasbihBeadTrack, {
  MATERIAL_PALETTES,
  MATERIAL_SPRITES,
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
      onPrimary: '#002110',
      progressTrack: 'rgba(85, 191, 131, 0.18)',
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
    onPrimary: '#FFFFFF',
    progressTrack: 'rgba(14, 107, 78, 0.14)',
    sheetBg: '#FFFFFF',
    rowBg: '#FAF9F6',
    closeBg: '#FAF9F6',
    backdrop: 'rgba(17, 19, 21, 0.40)',
    swatchBorder: 'rgba(17, 19, 21, 0.2)',
  };
}

export default function TasbihScreen({ navigation }) {
  const { theme } = useTheme();
  const {
    count,
    target,
    material,
    orientation,
    dhikrId,
    hapticsEnabled,
    increment,
    decrement,
    reset,
    setMaterial,
    setOrientation,
    setDhikr,
    setTarget,
    setHapticsEnabled,
  } = useTasbih();

  const [dhikrModalVisible, setDhikrModalVisible] = useState(false);
  const [resetModalVisible, setResetModalVisible] = useState(false);
  const [completeDismissed, setCompleteDismissed] = useState(false);
  const [incrementDirection, setIncrementDirection] = useState(null);
  const [customTargetInput, setCustomTargetInput] = useState('');

  const arrowAnim = useRef(new Animated.Value(0)).current;

  const isDark = theme.mode === 'dark';
  const colors = useMemo(() => getStitchColors(isDark), [isDark]);
  const activeDhikr = useMemo(() => getDhikrPreset(dhikrId), [dhikrId]);
  const isVertical = orientation === 'vertical';
  const isAtLimit = target !== null && count >= target;
  const targetLabel = target === null ? '∞' : String(target);
  const progressRatio = target && target > 0 ? Math.min(1, Math.max(0, count / target)) : 0;
  const showCompleteOverlay = isAtLimit && !completeDismissed;

  useEffect(() => {
    if (!isAtLimit) {
      setCompleteDismissed(false);
    }
  }, [isAtLimit, dhikrId, target]);

  useEffect(() => {
    if (count === 0) {
      setIncrementDirection(null);
    }
  }, [count]);

  useEffect(() => {
    arrowAnim.setValue(0);
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(arrowAnim, {
          toValue: 1,
          duration: 750,
          useNativeDriver: true,
        }),
        Animated.timing(arrowAnim, {
          toValue: 0,
          duration: 750,
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => {
      loop.stop();
    };
  }, [arrowAnim, isVertical]);

  const arrowTranslate = arrowAnim.interpolate({
    inputRange: [0, 1],
    outputRange: incrementDirection === -1 ? [0, -8] : [0, 8],
  });

  const handleAdvance = () => {
    increment();
  };

  const handleDecrement = () => {
    decrement();
  };

  const handleDirectionLock = (dir) => {
    setIncrementDirection(dir);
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
    setResetModalVisible(true);
  };

  const handleResetConfirmed = () => {
    setResetModalVisible(false);
    setCompleteDismissed(false);
    setIncrementDirection(null);
    reset();
  };

  const handleCompleteReset = () => {
    setCompleteDismissed(false);
    setIncrementDirection(null);
    reset();
  };

  const statusPillText = isVertical
    ? activeDhikr.transliteration
    : `${activeDhikr.transliteration} · Tap to change`;
  const swipeHintText = isAtLimit
    ? 'Target reached · Tap Reset to start again'
    : 'Swipe bead to count';

  const renderHeroReadout = (verticalLayout) => (
    <View
      style={[
        styles.readoutSection,
        verticalLayout && styles.readoutSectionVertical,
      ]}
      pointerEvents="box-none"
    >
      <Pressable
        testID="tasbih-dhikr-trigger"
        accessibilityRole="button"
        accessibilityLabel={`Current dhikr ${activeDhikr.transliteration}. Tap to choose dhikr.`}
        onPress={() => setDhikrModalVisible(true)}
        style={styles.dhikrTrigger}
      >
        <Text
          testID="tasbih-arabic-phrase"
          style={[
            styles.arabicPhrase,
            verticalLayout ? styles.arabicPhraseVertical : styles.arabicPhraseHorizontal,
            { color: colors.primary },
          ]}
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

      <View style={styles.counterRow} pointerEvents="box-none">
        <Text
          testID="tasbih-count"
          style={[
            styles.countValue,
            verticalLayout ? styles.countValueVertical : styles.countValueHorizontal,
            { color: colors.ink },
          ]}
        >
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

      {target !== null && (
        <View
          testID="tasbih-progress-track"
          style={[
            styles.progressTrack,
            verticalLayout ? styles.progressTrackVertical : styles.progressTrackHorizontal,
            { backgroundColor: colors.progressTrack },
          ]}
        >
          <View
            testID="tasbih-progress-fill"
            style={[
              styles.progressFill,
              {
                width: `${Math.round(progressRatio * 100)}%`,
                backgroundColor: colors.primary,
              },
            ]}
          />
        </View>
      )}

      {/* Swipe Instruction with Animated Directional Arrow */}
      <View style={[styles.swipeHintRow, verticalLayout && styles.swipeHintRowVertical]} pointerEvents="none">
        <Text
          testID="tasbih-swipe-hint"
          style={[
            styles.swipeHint,
            verticalLayout && styles.swipeHintVertical,
            { color: isAtLimit ? colors.primary : colors.muted },
          ]}
        >
          {swipeHintText}
        </Text>
        {!isAtLimit && (
          <Animated.View
            testID="tasbih-swipe-arrow"
            style={{
              transform: [
                isVertical
                  ? { translateY: arrowTranslate }
                  : { translateX: arrowTranslate },
              ],
            }}
          >
            <Ionicons
              name={
                incrementDirection === null
                  ? (isVertical ? 'swap-vertical' : 'swap-horizontal')
                  : isVertical
                    ? (incrementDirection === -1 ? 'arrow-up' : 'arrow-down')
                    : (incrementDirection === -1 ? 'arrow-back' : 'arrow-forward')
              }
              size={15}
              color={colors.primary}
            />
          </Animated.View>
        )}
      </View>
    </View>
  );

  const renderResetButton = () => (
    <TouchableOpacity
      testID="tasbih-reset-button"
      accessibilityRole="button"
      accessibilityLabel="Reset Tasbih count"
      onPress={handleConfirmReset}
      hitSlop={{ top: 8, bottom: 8, left: 10, right: 10 }}
      style={[
        styles.prominentResetBtn,
        {
          backgroundColor: colors.primary,
          shadowColor: colors.primary,
          opacity: count === 0 ? 0.45 : 1,
        },
      ]}
    >
      <Ionicons name="refresh" size={18} color={colors.onPrimary} />
      <Text style={[styles.prominentResetText, { color: colors.onPrimary }]}>
        Reset
      </Text>
    </TouchableOpacity>
  );

  return (
    <View style={[styles.safeArea, { backgroundColor: colors.surface }]}>
      {/* Full-Screen Edge-to-Edge Tasbih Strand (extends into top safe area in Vertical mode) */}
      <View
        testID={isVertical ? 'tasbih-vertical-stage' : 'tasbih-horizontal-stage'}
        style={styles.fullBleedStrand}
      >
        <TasbihBeadTrack
          count={count}
          target={target}
          material={material}
          orientation={orientation}
          onAdvance={handleAdvance}
          onDecrement={handleDecrement}
          onDirectionLock={handleDirectionLock}
          incrementDirection={incrementDirection}
          isDark={isDark}
          isAtLimit={isAtLimit}
          hapticsEnabled={hapticsEnabled}
        />
      </View>

      <SafeAreaView
        style={styles.safeAreaOverlay}
        edges={['top', 'left', 'right']}
        pointerEvents="box-none"
      >
        {/* Clean transparent editorial header floating over full-bleed strand */}
        <View style={styles.headerBar} pointerEvents="box-none">
        <View style={styles.header} pointerEvents="box-none">
          <View style={styles.headerLeftRow} pointerEvents="box-none">
            <TouchableOpacity
              testID="tasbih-back-button"
              accessibilityRole="button"
              accessibilityLabel="Back to Home"
              onPress={() => {
                if (navigation?.canGoBack?.()) {
                  navigation.goBack();
                } else {
                  navigation?.navigate?.('Home');
                }
              }}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              style={styles.headerBackBtn}
            >
              <Ionicons name="chevron-back" size={24} color={colors.ink} />
            </TouchableOpacity>
            <View style={styles.headerTitleCol} pointerEvents="none">
              <Text style={[styles.title, { color: colors.ink }]}>Tasbih</Text>
            </View>
          </View>

          <View style={styles.headerControls}>
            <TouchableOpacity
              testID="tasbih-haptics-toggle"
              accessibilityRole="button"
              accessibilityState={{ selected: hapticsEnabled }}
              accessibilityLabel={`Haptics ${hapticsEnabled ? 'on' : 'off'}. Tap to toggle.`}
              onPress={() => setHapticsEnabled(!hapticsEnabled)}
              style={[
                styles.headerCircleBtn,
                {
                  backgroundColor: hapticsEnabled ? colors.sageBg : colors.containerLow,
                  borderColor: hapticsEnabled ? colors.sageBorder : colors.border,
                },
              ]}
            >
              <MaterialCommunityIcons
                name={hapticsEnabled ? 'vibrate' : 'vibrate-off'}
                size={21}
                color={hapticsEnabled ? colors.primary : colors.muted}
              />
            </TouchableOpacity>

            <TouchableOpacity
              testID="tasbih-orientation-toggle"
              accessibilityRole="button"
              accessibilityLabel={`Orientation: ${isVertical ? 'Vertical' : 'Horizontal'}. Tap to switch.`}
              onPress={handleToggleOrientation}
              style={[
                styles.headerCircleBtn,
                {
                  backgroundColor: colors.containerLow,
                  borderColor: colors.border,
                },
              ]}
            >
              <Ionicons
                name={isVertical ? 'swap-vertical' : 'swap-horizontal'}
                size={21}
                color={colors.primary}
              />
            </TouchableOpacity>
          </View>
        </View>
      </View>

      {/* Transparent Stage Overlay below header */}
      <View style={styles.stageArea} pointerEvents="box-none">
        <View style={styles.screenContainer} pointerEvents="box-none">
          {isVertical ? (
            /* Vertical Split Canvas: Left column controls, right-thumb curved strand */
            <View style={styles.verticalLeftColumn} pointerEvents="box-none">
              {renderHeroReadout(true)}
              <View style={styles.verticalResetWrap} pointerEvents="box-none">
                {renderResetButton()}
              </View>
            </View>
          ) : (
            /* Horizontal Mode: Upper Hero Counter & Readout above the horizontal arc */
            <View style={styles.topOverlay} pointerEvents="box-none">
              {renderHeroReadout(false)}
            </View>
          )}

          {/* Bottom Reset Button (Horizontal only) + 5-Column Bead Style Picker */}
          <View style={styles.bottomOverlay} pointerEvents="box-none">
            {!isVertical && (
              <View style={styles.resetButtonWrap} pointerEvents="box-none">
                {renderResetButton()}
              </View>
            )}

            <View style={styles.materialSection} pointerEvents="box-none">
              <View style={styles.materialHeader} pointerEvents="none">
                <Text style={[styles.materialHeaderTitle, { color: colors.muted }]}>
                  Bead Style
                </Text>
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
                      <Image
                        testID={`tasbih-material-sprite-${item}`}
                        source={MATERIAL_SPRITES[item]}
                        style={styles.swatchSprite}
                        resizeMode="contain"
                      />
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
        </View>
      </View>

      {/* Target Reached Centered Overlay Card */}
      {showCompleteOverlay && (
        <View
          testID="tasbih-complete-overlay"
          style={[styles.completeBackdrop, { backgroundColor: colors.backdrop }]}
        >
          <View
            style={[
              styles.completeCard,
              {
                backgroundColor: colors.sheetBg,
                borderColor: colors.border,
              },
            ]}
          >
            <View style={[styles.completeIconCircle, { backgroundColor: colors.sageBg }]}>
              <Ionicons name="checkmark-circle" size={32} color={colors.primary} />
            </View>
            <Text style={[styles.completeTitle, { color: colors.ink }]}>
              Target Reached!
            </Text>
            <Text style={[styles.completeMessage, { color: colors.muted }]}>
              {`${count} / ${target} ${activeDhikr.transliteration}`}
            </Text>
            <TouchableOpacity
              testID="tasbih-complete-reset"
              accessibilityRole="button"
              accessibilityLabel="Reset Counter"
              onPress={handleCompleteReset}
              style={[
                styles.completeResetBtn,
                { backgroundColor: colors.primary },
              ]}
            >
              <Ionicons name="refresh" size={16} color="#FFFFFF" />
              <Text style={styles.completeResetText}>Reset Counter</Text>
            </TouchableOpacity>
            <TouchableOpacity
              testID="tasbih-complete-close"
              accessibilityRole="button"
              accessibilityLabel="Close"
              onPress={() => setCompleteDismissed(true)}
              style={styles.completeCloseBtn}
            >
              <Text style={[styles.completeCloseText, { color: colors.muted }]}>
                Close
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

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

      {/* Custom Reset Confirmation Modal */}
      <Modal
        visible={resetModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setResetModalVisible(false)}
      >
        <View style={[styles.resetModalBackdrop, { backgroundColor: colors.backdrop }]}>
          <Pressable
            testID="tasbih-reset-backdrop"
            style={StyleSheet.absoluteFill}
            onPress={() => setResetModalVisible(false)}
          />
          <View
            testID="tasbih-reset-modal"
            style={[
              styles.resetModalCard,
              {
                backgroundColor: colors.sheetBg,
                borderColor: colors.border,
              },
            ]}
          >
            <Text style={[styles.resetModalTitle, { color: colors.ink }]}>
              Reset Tasbih?
            </Text>
            <Text style={[styles.resetModalMessage, { color: colors.muted }]}>
              {`Reset "${activeDhikr.transliteration}" count (${count}) back to 0?`}
            </Text>
            <View style={styles.resetModalActions}>
              <TouchableOpacity
                testID="tasbih-reset-cancel"
                accessibilityRole="button"
                accessibilityLabel="Cancel reset"
                onPress={() => setResetModalVisible(false)}
                style={[
                  styles.resetModalCancelBtn,
                  {
                    backgroundColor: colors.rowBg,
                    borderColor: colors.border,
                  },
                ]}
              >
                <Text style={[styles.resetModalCancelText, { color: colors.ink }]}>
                  Cancel
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                testID="tasbih-reset-confirm"
                accessibilityRole="button"
                accessibilityLabel="Reset Counter"
                onPress={handleResetConfirmed}
                style={[
                  styles.resetModalConfirmBtn,
                  { backgroundColor: colors.primary },
                ]}
              >
                <Text style={styles.resetModalConfirmText}>Reset Counter</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    position: 'relative',
  },
  safeAreaOverlay: {
    flex: 1,
  },
  headerBar: {
    paddingTop: 10,
    paddingBottom: 10,
    zIndex: 20,
  },
  stageArea: {
    flex: 1,
    overflow: 'hidden',
    position: 'relative',
  },
  fullBleedStrand: {
    ...StyleSheet.absoluteFillObject,
  },
  screenContainer: {
    flex: 1,
    justifyContent: 'space-between',
    paddingTop: 8,
    paddingBottom: 112,
  },
  topOverlay: {
    gap: 4,
  },
  verticalLeftColumn: {
    flex: 1,
    width: '54%',
    paddingLeft: 20,
    justifyContent: 'center',
    alignItems: 'flex-start',
  },
  verticalResetWrap: {
    marginTop: 18,
    alignItems: 'flex-start',
  },
  bottomOverlay: {
    gap: 14,
  },
  swipeHintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 8,
  },
  swipeHintRowVertical: {
    justifyContent: 'flex-start',
  },
  swipeHint: {
    fontFamily: 'Syne-Bold',
    fontSize: 12.5,
    lineHeight: 16,
    letterSpacing: 0.2,
    textAlign: 'center',
  },
  swipeHintVertical: {
    textAlign: 'left',
  },
  resetButtonWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  prominentResetBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 28,
    paddingVertical: 13,
    borderRadius: 999,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.22,
    shadowRadius: 12,
    elevation: 5,
  },
  prominentResetText: {
    fontFamily: 'Syne-Bold',
    fontSize: 15,
    lineHeight: 18,
  },
  completeBackdrop: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 28,
    zIndex: 40,
  },
  completeCard: {
    width: '100%',
    maxWidth: 340,
    borderRadius: 28,
    borderWidth: 1,
    paddingHorizontal: 24,
    paddingVertical: 28,
    alignItems: 'center',
    gap: 10,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.2,
    shadowRadius: 24,
    elevation: 18,
  },
  completeIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  completeTitle: {
    fontFamily: 'Unbounded-Bold',
    fontSize: 19,
    lineHeight: 24,
    textAlign: 'center',
  },
  completeMessage: {
    fontFamily: 'Syne-Bold',
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 8,
  },
  completeResetBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    width: '100%',
    height: 46,
    borderRadius: 14,
  },
  completeResetText: {
    fontFamily: 'Syne-Bold',
    fontSize: 14,
    color: '#FFFFFF',
  },
  completeCloseBtn: {
    paddingVertical: 8,
    paddingHorizontal: 16,
  },
  completeCloseText: {
    fontFamily: 'Syne-Bold',
    fontSize: 13,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 20,
  },
  headerLeftRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 1,
  },
  headerBackBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: -8,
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
    gap: 10,
  },
  headerCircleBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  readoutSection: {
    alignItems: 'center',
    gap: 6,
    marginTop: 6,
    paddingHorizontal: 20,
  },
  readoutSectionVertical: {
    alignItems: 'flex-start',
    paddingHorizontal: 0,
    marginTop: 0,
    gap: 8,
  },
  dhikrTrigger: {
    paddingVertical: 2,
  },
  arabicPhrase: {
    fontWeight: '700',
  },
  arabicPhraseHorizontal: {
    fontSize: 40,
    lineHeight: 54,
    textAlign: 'center',
  },
  arabicPhraseVertical: {
    fontSize: 38,
    lineHeight: 52,
    textAlign: 'left',
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 5,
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
    gap: 8,
    marginTop: 4,
  },
  countValue: {
    fontFamily: 'Unbounded-Bold',
    letterSpacing: -1,
    fontVariant: ['tabular-nums'],
  },
  countValueHorizontal: {
    fontSize: 74,
    lineHeight: 82,
  },
  countValueVertical: {
    fontSize: 66,
    lineHeight: 74,
  },
  countTarget: {
    fontFamily: 'Unbounded-Bold',
    fontSize: 20,
    lineHeight: 26,
    fontVariant: ['tabular-nums'],
  },
  progressTrack: {
    height: 6,
    borderRadius: 999,
    overflow: 'hidden',
    marginTop: 4,
  },
  progressTrackHorizontal: {
    width: 196,
  },
  progressTrackVertical: {
    width: 168,
  },
  progressFill: {
    height: '100%',
    borderRadius: 999,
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
  resetPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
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
  swatchSprite: {
    width: 26,
    height: 26,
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
  resetModalBackdrop: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  resetModalCard: {
    width: '100%',
    maxWidth: 360,
    borderRadius: 24,
    borderWidth: 1,
    paddingHorizontal: 20,
    paddingTop: 22,
    paddingBottom: 18,
    gap: 10,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.18,
    shadowRadius: 24,
    elevation: 16,
  },
  resetModalTitle: {
    fontFamily: 'Unbounded-Bold',
    fontSize: 17,
    lineHeight: 22,
  },
  resetModalMessage: {
    fontFamily: 'Syne-Regular',
    fontSize: 13.5,
    lineHeight: 20,
  },
  resetModalActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 8,
  },
  resetModalCancelBtn: {
    height: 40,
    paddingHorizontal: 16,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resetModalCancelText: {
    fontFamily: 'Syne-Bold',
    fontSize: 13,
  },
  resetModalConfirmBtn: {
    height: 40,
    paddingHorizontal: 18,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resetModalConfirmText: {
    fontFamily: 'Syne-Bold',
    fontSize: 13,
    color: '#FFFFFF',
  },
});
