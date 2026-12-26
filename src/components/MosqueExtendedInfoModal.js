import React, { useState, useEffect, useContext, useMemo } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Platform,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '../firebaseConfig';
import { MosqueContext } from '../context/MosqueContext';
import { useAuth } from '../context/AuthContext';
import LoginModal from './LoginModal';
import ContributionFlowModal from './ContributionFlowModal';
import SuggestEditModal from './SuggestEditModal';
import CuisineBadge from './CuisineBadge';
import { getCuisineCategory } from '../utils/cuisineHelper';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeContext';
import { parseOpeningHours, getTodayOpeningHours } from '../utils/openingHours';

const MosqueExtendedInfoModal = ({
  visible,
  onClose,
  mosque,
  activeCategory = 'mosque',
  crowdsourcedData,
  openingHours,
  deepLoading = false,
}) => {
  const isFood = activeCategory === 'food';
  const insets = useSafeAreaInsets();
  const { theme } = useTheme();
  const { user, isLoggedIn } = useAuth();
  const { fetchPlaceFromFirebase } = useContext(MosqueContext);
  const [showLoginModal, setShowLoginModal] = useState(false);
  const [showContributionFlow, setShowContributionFlow] = useState(false);
  const [showEditForm, setShowEditForm] = useState(false);
  const [pendingAction, setPendingAction] = useState(null); // 'questions' | 'edit' | null
  const [hoursExpanded, setHoursExpanded] = useState(false);

  const isDark = theme.mode === 'dark';
  const isOpenNow = openingHours?.openNow;
  const weekdayDescriptions = openingHours?.weekdayDescriptions;

  const parsedHours = useMemo(
    () => parseOpeningHours(weekdayDescriptions),
    [weekdayDescriptions]
  );

  const todayParsedHours = useMemo(
    () => getTodayOpeningHours(parsedHours),
    [parsedHours]
  );

  useEffect(() => {
    if (!visible) {
      setHoursExpanded(false);
    }
  }, [visible, mosque?.id]);

  // Auto-open previously clicked action once user finishes logging in
  useEffect(() => {
    if (isLoggedIn && pendingAction) {
      if (pendingAction === 'questions') {
        setShowContributionFlow(true);
      } else if (pendingAction === 'edit') {
        setShowEditForm(true);
      }
      setPendingAction(null);
    }
  }, [isLoggedIn, pendingAction]);
  
  if (!mosque) return null;

  const handleConfirm = async (fieldKey, currentValue) => {
    if (!isLoggedIn) {
      setPendingAction('questions'); // we'll just prompt login
      setShowLoginModal(true);
      return;
    }
    
    try {
      const docRef = doc(db, 'places', mosque.id);
      const snapshot = await getDoc(docRef);
      const currentData = snapshot.exists() ? snapshot.data() : {};
      
      const payload = {};
      const fieldData = currentData[fieldKey] || {};
      const votedBy = fieldData.voted_by || [];
      const confirmations = fieldData.confirmations || 1; // Assuming implicit 1 vote if it exists
      
      if (votedBy.includes(user.uid)) return; // Already voted logic handled by UI anyway, but safety check

      payload[fieldKey] = {
        value: currentValue,
        confirmations: confirmations + 1,
        voted_by: [...votedBy, user.uid]
      };
      
      await setDoc(docRef, payload, { merge: true });
      fetchPlaceFromFirebase(mosque.id);
    } catch (e) {
      console.error(e);
      Alert.alert("Error", "Could not confirm data.");
    }
  };

  const renderTrustScore = (fieldKey, booleanValue) => {
    const fieldObj = crowdsourcedData?.[fieldKey];
    const isAvailable = booleanValue;
    
    // Standard direct values from before Phase 13 might not be objects
    let confirmations = 1;
    let hasVoted = false;

    if (fieldObj && typeof fieldObj === 'object' && fieldObj.value !== undefined) {
      confirmations = fieldObj.confirmations || 1;
      hasVoted = fieldObj.voted_by?.includes(user?.uid);
    } else if (fieldObj !== undefined) {
       // Legacy value mapping
       confirmations = 1;
    } else {
       // No value exists
       return null;
    }

    const voteColor = hasVoted ? theme.subText : (theme.mode === 'dark' ? theme.brandLightGreen : theme.brandDeepGreen);

    return (
      <View style={styles.trustScoreRow}>
        <Text style={[styles.amenityValue, isAvailable ? styles.valueYes : styles.valueNo]}>
          {isAvailable ? 'Available' : 'Not Available'}
        </Text>
        <Text style={[styles.trustScoreText, { color: theme.subText }]}> • Confirmed by {confirmations}</Text>
        <TouchableOpacity 
          style={[
            styles.confirmBtn, 
            { 
              backgroundColor: theme.mode === 'dark' ? 'rgba(14, 137, 83, 0.2)' : '#EAF5EB', 
              borderColor: theme.mode === 'dark' ? theme.brandEmerald : theme.brandLightGreen 
            }, 
            hasVoted && { backgroundColor: theme.chipBg, borderColor: theme.border }
          ]} 
          onPress={() => handleConfirm(fieldKey, isAvailable)}
          disabled={hasVoted}
        >
          <Text style={[styles.confirmBtnText, { color: voteColor }]}>
            <Ionicons name="thumbs-up-outline" size={14} color={voteColor} /> Confirm
          </Text>
        </TouchableOpacity>
      </View>
    );
  };
  
  // Helper to safely extract boolean value whether it's an object or legacy literal
  const getFieldValue = (fieldKey) => {
    const field = crowdsourcedData?.[fieldKey];
    if (field && typeof field === 'object' && field.value !== undefined) return field.value;
    return !!field;
  };

  const handleAnswerQuestions = () => {
    if (!isLoggedIn) {
      setPendingAction('questions');
      setShowLoginModal(true);
    } else {
      setShowContributionFlow(true);
    }
  };

  const handleSuggestEdit = () => {
    if (!isLoggedIn) {
      setPendingAction('edit');
      setShowLoginModal(true);
    } else {
      setShowEditForm(true);
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <View style={[styles.container, { paddingTop: Platform.OS === 'android' ? insets.top : 0, backgroundColor: theme.background }]}>
        <View style={[styles.header, { backgroundColor: theme.card, borderBottomColor: theme.border }]}>
          <Text style={[styles.headerTitle, { color: theme.text }]} numberOfLines={1}>{mosque.displayName?.text} Info</Text>
          <TouchableOpacity onPress={onClose} style={[styles.closeBtn, { backgroundColor: theme.chipBg }]}>
            <Text style={[styles.closeBtnText, { color: theme.text }]}>✕</Text>
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={styles.content}>
          {activeCategory === 'food' && Boolean(getCuisineCategory(mosque)) && (
            <View
              style={[
                styles.section,
                styles.cuisineOverviewCard,
                {
                  backgroundColor: theme.card,
                  borderColor: isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(15, 23, 42, 0.06)',
                },
              ]}
            >
              <Text style={[styles.cuisineOverviewLabel, { color: theme.subText }]}>Cuisine</Text>
              <CuisineBadge place={mosque} />
            </View>
          )}
          <View
            style={[
              styles.section,
              styles.hoursCard,
              {
                backgroundColor: theme.card,
                borderColor: isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(15, 23, 42, 0.06)',
              },
            ]}
          >
            <View style={styles.hoursCardHeader}>
              <View
                style={[
                  styles.hoursIconBadge,
                  {
                    backgroundColor: isDark
                      ? 'rgba(245, 158, 11, 0.18)'
                      : 'rgba(245, 158, 11, 0.12)',
                  },
                ]}
              >
                <Ionicons name="time-outline" size={18} color="#F59E0B" />
              </View>
              <View style={styles.hoursHeaderText}>
                <Text style={[styles.hoursCardTitle, { color: theme.text }]}>Opening Hours</Text>
                {todayParsedHours ? (
                  <Text style={[styles.hoursCardSubtitle, { color: theme.subText }]}>
                    Today:{' '}
                    <Text style={[styles.hoursTodayValue, { color: theme.text }]}>
                      {todayParsedHours.hours}
                    </Text>
                  </Text>
                ) : null}
              </View>
              {deepLoading ? (
                <ActivityIndicator
                  testID="opening-hours-loading"
                  size="small"
                  color={theme.primary}
                />
              ) : isOpenNow !== undefined ? (
                <View
                  style={[
                    styles.statusPill,
                    {
                      backgroundColor: isOpenNow
                        ? isDark
                          ? 'rgba(74, 222, 128, 0.15)'
                          : '#ECFDF5'
                        : isDark
                          ? 'rgba(239, 68, 68, 0.15)'
                          : '#FEF2F2',
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.statusPillText,
                      {
                        color: isOpenNow
                          ? isDark
                            ? '#4ade80'
                            : '#059669'
                          : isDark
                            ? '#f87171'
                            : '#DC2626',
                      },
                    ]}
                  >
                    {isOpenNow ? 'Open Now' : 'Closed'}
                  </Text>
                </View>
              ) : null}
            </View>

            {parsedHours.length > 0 ? (
              <>
                <TouchableOpacity
                  onPress={() => setHoursExpanded((prev) => !prev)}
                  style={[styles.hoursTogglePill, { backgroundColor: theme.chipBg }]}
                  activeOpacity={0.7}
                >
                  <Text style={[styles.hoursToggleText, { color: theme.text }]}>
                    {hoursExpanded ? 'Hide weekly schedule' : 'View full weekly schedule'}
                  </Text>
                  <Ionicons
                    name={hoursExpanded ? 'chevron-up' : 'chevron-down'}
                    size={14}
                    color={theme.subText}
                  />
                </TouchableOpacity>

                {hoursExpanded && (
                  <View
                    style={[
                      styles.scheduleContainer,
                      {
                        borderTopColor: isDark
                          ? 'rgba(255, 255, 255, 0.08)'
                          : 'rgba(0, 0, 0, 0.06)',
                      },
                    ]}
                  >
                    {parsedHours.map((item, idx) => {
                      const isToday = todayParsedHours && item.raw === todayParsedHours.raw;
                      return (
                        <View
                          key={`${item.day}-${idx}`}
                          style={[
                            styles.scheduleRow,
                            isToday && {
                              backgroundColor: isDark
                                ? 'rgba(16, 185, 129, 0.12)'
                                : 'rgba(16, 185, 129, 0.08)',
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.scheduleDay,
                              { color: isToday ? theme.primary : theme.text },
                            ]}
                          >
                            {item.day}
                            {isToday ? ' (Today)' : ''}
                          </Text>
                          <Text
                            style={[
                              styles.scheduleTime,
                              { color: isToday ? theme.primary : theme.subText },
                            ]}
                          >
                            {item.hours}
                          </Text>
                        </View>
                      );
                    })}
                  </View>
                )}
              </>
            ) : !deepLoading ? (
              <Text style={[styles.noDataText, styles.hoursEmptyText, { color: theme.subText }]}>
                Opening hours not available
              </Text>
            ) : null}
          </View>

          {!isFood && (
            <>
              <View style={[styles.section, { backgroundColor: theme.card }]}>
                <Text style={[styles.sectionTitle, { color: theme.text }]}>Amenities</Text>
                
                <View style={[styles.amenityRow, { borderBottomColor: theme.border }]}>
                   <MaterialCommunityIcons name="human-male-female" size={24} color={theme.text} style={styles.amenityIcon} />
                  <View style={styles.amenityTextContainer}>
                    <Text style={[styles.amenityLabel, { color: theme.text }]}>Women's Section</Text>
                    {renderTrustScore('hasWomens', getFieldValue('hasWomens'))}
                  </View>
                </View>

                <View style={[styles.amenityRow, { borderBottomColor: theme.border }]}>
                   <Ionicons name="accessibility-outline" size={24} color={theme.text} style={styles.amenityIcon} />
                  <View style={styles.amenityTextContainer}>
                    <Text style={[styles.amenityLabel, { color: theme.text }]}>Wheelchair Accessible</Text>
                    {renderTrustScore('wheelchair', getFieldValue('wheelchair'))}
                  </View>
                </View>

                <View style={[styles.amenityRow, { borderBottomColor: theme.border }]}>
                    <MaterialCommunityIcons name="water-outline" size={24} color={theme.text} style={styles.amenityIcon} />
                  <View style={styles.amenityTextContainer}>
                    <Text style={[styles.amenityLabel, { color: theme.text }]}>Wudu Facilities</Text>
                    {renderTrustScore('wudu', getFieldValue('wudu'))}
                  </View>
                </View>
              </View>

              <View style={[styles.section, { backgroundColor: theme.card }]}>
                <Text style={[styles.sectionTitle, { color: theme.text }]}>Jummah Times</Text>
                {crowdsourcedData?.jummahTimes?.length > 0 ? (
                  crowdsourcedData.jummahTimes.map((time, idx) => (
                    <View key={idx} style={[styles.timeRow, { borderBottomColor: theme.border }]}>
                      <MaterialCommunityIcons name="mosque" size={20} color={theme.text} style={styles.timeIcon} />
                      <Text style={[styles.timeText, { color: theme.text }]}>{time}</Text>
                    </View>
                  ))
                ) : (
                  <Text style={[styles.noDataText, { color: theme.subText }]}>No Jummah times available</Text>
                )}
              </View>

              <View style={styles.ctaContainer}>
                <View style={[styles.ctaMainBlock, { backgroundColor: theme.card }]}>
                  <Text style={[styles.ctaSubtitle, { color: theme.subText }]}>Know this place? Help the community by filling in missing info.</Text>
                  <TouchableOpacity style={[styles.ctaButton, { backgroundColor: theme.primary }]} onPress={handleAnswerQuestions} activeOpacity={0.8}>
                    <Text style={styles.ctaButtonText}>Answer quick questions</Text>
                  </TouchableOpacity>
                </View>
                
                <TouchableOpacity onPress={handleSuggestEdit} style={styles.secondaryCtaBtn} activeOpacity={0.6}>
                  <Text style={[styles.secondaryCtaText, { color: theme.subText }]}>Spot an error? Suggest an edit.</Text>
                </TouchableOpacity>
              </View>
            </>
          )}
        </ScrollView>
      </View>
      
      {!isFood && (
        <>
          <LoginModal 
            visible={showLoginModal} 
            onClose={() => setShowLoginModal(false)} 
          />

          <ContributionFlowModal 
            visible={showContributionFlow}
            onClose={() => setShowContributionFlow(false)}
            mosque={mosque}
          />

          <SuggestEditModal
            visible={showEditForm}
            onClose={() => setShowEditForm(false)}
            mosque={mosque}
            initialData={crowdsourcedData}
          />
        </>
      )}
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
    backgroundColor: '#fff',
  },
  headerTitle: {
    fontSize: 18,
    fontFamily: 'Unbounded-Bold',
    color: '#0f172a',
    flex: 1,
  },
  cuisineOverviewCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderWidth: 1,
  },
  cuisineOverviewLabel: {
    fontSize: 13,
    fontFamily: 'Syne-Bold',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#f1f5f9',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 12,
  },
  closeBtnText: {
    fontSize: 14,
    fontFamily: 'Unbounded-Bold',
    color: '#334155',
  },
  content: {
    padding: 24,
    paddingBottom: 40,
  },
  section: {
    marginBottom: 32,
    backgroundColor: '#f8fafc',
    borderRadius: 16,
    padding: 20,
  },
  sectionTitle: {
    fontSize: 18,
    fontFamily: 'Unbounded-Bold',
    color: '#1e293b',
    marginBottom: 16,
    letterSpacing: -0.3,
  },
  amenityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#e2e8f0',
  },
  amenityIcon: {
    marginRight: 16,
    width: 32,
    textAlign: 'center',
  },
  amenityTextContainer: {
    flex: 1,
  },
  amenityLabel: {
    fontSize: 15,
    fontFamily: 'Syne-Bold',
    color: '#334155',
    marginBottom: 2,
  },
  amenityValue: {
    fontSize: 14,
    fontFamily: 'Syne-Regular',
  },
  trustScoreRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    marginTop: 2,
    gap: 4,
  },
  trustScoreText: {
    fontSize: 13,
    fontFamily: 'Syne-Regular',
    color: '#64748b',
    fontWeight: '500',
  },
  confirmBtn: {
    backgroundColor: '#EAF5EB',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#9DD1A1',
    marginLeft: 'auto',
  },
  confirmBtnDisabled: {
    backgroundColor: '#f1f5f9',
    borderColor: '#e2e8f0',
  },
  confirmBtnText: {
    fontSize: 12,
    fontFamily: 'Unbounded-Bold',
    color: '#0E6B4E',
  },
  confirmBtnTextDisabled: {
    color: '#94a3b8',
  },
  valueYes: {
    color: '#10b981',
  },
  valueNo: {
    color: '#ef4444',
  },
  timeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#e2e8f0',
  },
  timeIcon: {
    marginRight: 16,
    width: 32,
    textAlign: 'center',
  },
  timeText: {
    fontSize: 16,
    fontFamily: 'Syne-Bold',
    color: '#334155',
    fontWeight: '600',
  },
  noDataText: {
    fontSize: 15,
    fontFamily: 'Syne-Regular',
    color: '#64748b',
    fontStyle: 'italic',
  },
  hoursCard: {
    borderWidth: 1,
    padding: 16,
  },
  hoursCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  hoursIconBadge: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hoursHeaderText: {
    flex: 1,
  },
  hoursCardTitle: {
    fontSize: 15,
    fontFamily: 'Syne-Bold',
    letterSpacing: -0.2,
  },
  hoursCardSubtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  hoursTodayValue: {
    fontFamily: 'Syne-Bold',
    fontVariant: ['tabular-nums'],
  },
  statusPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  statusPillText: {
    fontSize: 11.5,
    fontFamily: 'Syne-Bold',
  },
  hoursTogglePill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    marginTop: 12,
  },
  hoursToggleText: {
    fontSize: 13,
    fontFamily: 'Syne-Bold',
  },
  scheduleContainer: {
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 4,
  },
  scheduleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderRadius: 8,
  },
  scheduleDay: {
    fontSize: 13,
    fontFamily: 'Syne-Bold',
  },
  scheduleTime: {
    fontSize: 13,
    fontVariant: ['tabular-nums'],
  },
  hoursEmptyText: {
    marginTop: 12,
  },
  ctaContainer: {
    marginTop: 10,
    alignItems: 'center',
    paddingVertical: 24,
  },
  ctaMainBlock: {
    alignItems: 'center',
    backgroundColor: '#fff',
    padding: 24,
    borderRadius: 20,
    width: '100%',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 2,
    marginBottom: 24,
  },
  ctaSubtitle: {
    fontSize: 16,
    fontFamily: 'Syne-Regular',
    color: '#475569',
    marginBottom: 20,
    textAlign: 'center',
    fontWeight: '500',
    lineHeight: 24,
  },
  ctaButton: {
    backgroundColor: '#0E8953',
    width: '100%',
    paddingVertical: 16,
    borderRadius: 14,
    alignItems: 'center',
    shadowColor: '#0E8953',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 4,
  },
  ctaButtonText: {
    color: '#fff',
    fontSize: 16,
    fontFamily: 'Unbounded-Bold',
  },
  secondaryCtaBtn: {
    paddingVertical: 12,
  },
  secondaryCtaText: {
    fontSize: 14,
    color: '#64748b',
    fontFamily: 'Unbounded-Bold',
    textDecorationLine: 'underline',
  },
});

export default MosqueExtendedInfoModal;
