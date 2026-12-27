import React from 'react';
import {
  Alert,
  Linking,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeContext';

const SUPPORT_URL = 'https://buymeacoffee.com/muslimatlas';

export default function SupportSection() {
  const { theme } = useTheme();

  const handleSupport = async () => {
    try {
      const supported = await Linking.canOpenURL(SUPPORT_URL);
      if (supported) {
        await Linking.openURL(SUPPORT_URL);
      } else {
        Alert.alert('Unable to open URL', 'Could not open the browser link.');
      }
    } catch (error) {
      console.error(error);
      Alert.alert('Unable to open URL', 'Could not open the browser link.');
    }
  };

  return (
    <View style={styles.sectionContainer}>
      <Text style={[styles.sectionHeader, { color: theme.subText }]}>Support</Text>
      <View style={[styles.groupedCard, { backgroundColor: theme.card, borderColor: theme.border }]}>
        <TouchableOpacity
          style={styles.rowTouch}
          onPress={handleSupport}
          activeOpacity={0.6}
        >
          <View style={styles.rowInner}>
            <View style={styles.squircle}>
              <Ionicons name="cafe" size={17} color="#FFFFFF" />
            </View>
            <View style={styles.rowLabelContainer}>
              <Text style={[styles.rowTitle, { color: theme.text }]} numberOfLines={1}>
                Support Server Costs
              </Text>
              <Text style={[styles.rowSubtitle, { color: theme.subText }]} numberOfLines={1}>
                Buy us a coffee
              </Text>
            </View>
            <Ionicons
              name="chevron-forward"
              size={17}
              color={theme.subText}
              style={styles.chevron}
            />
          </View>
        </TouchableOpacity>
      </View>
      <Text style={[styles.sectionFooter, { color: theme.subText }]}>
        Muslim Atlas uses accurate location databases and live timetable services. Thank you for your support!
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  sectionContainer: {
    marginBottom: 24,
  },
  sectionHeader: {
    fontFamily: 'Syne-Bold',
    fontSize: 12,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginLeft: 32,
    marginBottom: 7,
  },
  sectionFooter: {
    fontSize: 13,
    fontWeight: '400',
    lineHeight: 18,
    letterSpacing: -0.08,
    marginLeft: 32,
    marginRight: 32,
    marginTop: 7,
  },
  groupedCard: {
    marginHorizontal: 16,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  rowTouch: {
    minHeight: 44,
    justifyContent: 'center',
  },
  rowInner: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 11,
  },
  squircle: {
    width: 29,
    height: 29,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
    backgroundColor: '#FF9500',
  },
  rowLabelContainer: {
    flex: 1,
    justifyContent: 'center',
  },
  rowTitle: {
    fontFamily: 'Syne-Bold',
    fontSize: 16,
    letterSpacing: -0.2,
  },
  rowSubtitle: {
    fontSize: 13,
    fontWeight: '400',
    letterSpacing: -0.08,
    marginTop: 2,
  },
  chevron: {
    marginLeft: 2,
    opacity: 0.35,
  },
});
