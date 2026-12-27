import React, { useState } from 'react';
import {
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import LoginModal from '../components/LoginModal';
import SupportSection from '../components/SupportSection';

function ProfileRow({ icon, iconColor, title, subtitle, destructive, onPress, showChevron, isLast }) {
  const { theme } = useTheme();

  return (
    <View style={styles.rowWrapper}>
      <TouchableOpacity
        style={styles.rowTouch}
        onPress={onPress}
        accessibilityRole={onPress ? 'button' : undefined}
        activeOpacity={0.6}
      >
        <View style={styles.rowInner}>
          {icon ? (
            <View style={[styles.squircle, { backgroundColor: iconColor }]}>
              <Ionicons name={icon} size={17} color="#FFFFFF" />
            </View>
          ) : null}
          <View style={styles.rowLabelContainer}>
            <Text
              style={[styles.rowTitle, { color: destructive ? theme.danger : theme.text }]}
              numberOfLines={1}
            >
              {title}
            </Text>
            {subtitle ? (
              <Text style={[styles.rowSubtitle, { color: theme.subText }]} numberOfLines={1}>
                {subtitle}
              </Text>
            ) : null}
          </View>
          {showChevron ? (
            <Ionicons name="chevron-forward" size={17} color={theme.subText} style={styles.chevron} />
          ) : null}
        </View>
      </TouchableOpacity>
      {!isLast ? <View style={[styles.separator, { backgroundColor: theme.border }]} /> : null}
    </View>
  );
}

function ProfileSection({ title, children }) {
  const { theme } = useTheme();

  return (
    <View style={styles.sectionContainer}>
      <Text style={[styles.sectionHeader, { color: theme.subText }]}>{title}</Text>
      <View style={[styles.groupedCard, { backgroundColor: theme.card, borderColor: theme.border }]}>
        {children}
      </View>
    </View>
  );
}

export default function ProfileScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const { user, isLoggedIn, logout } = useAuth();
  const { theme } = useTheme();
  const [showLoginModal, setShowLoginModal] = useState(false);

  const handleSignOut = () => {
    Alert.alert(
      'Sign Out',
      'Are you sure you want to sign out of your account?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Sign Out',
          style: 'destructive',
          onPress: async () => {
            await logout();
          },
        },
      ]
    );
  };

  return (
    <>
      <View style={[styles.container, { paddingTop: insets.top, backgroundColor: theme.background }]}>
        <View style={styles.header}>
          <Text style={[styles.headerTitle, { color: theme.text }]}>Profile</Text>
        </View>
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[styles.scrollContent, { paddingBottom: insets.bottom + 32 }]}
        >
          <ProfileSection title="Account">
            {isLoggedIn ? (
              <>
                <ProfileRow
                  icon="person"
                  iconColor="#34C759"
                  title={user?.email || 'Logged In User'}
                  subtitle="Signed in to Muslim Atlas"
                  isLast={false}
                />
                <ProfileRow
                  title="Sign Out"
                  destructive
                  onPress={handleSignOut}
                  isLast
                />
              </>
            ) : (
              <ProfileRow
                icon="person-outline"
                iconColor="#8E8E93"
                title="Sign In"
                subtitle="Join the community to suggest edits"
                showChevron
                onPress={() => setShowLoginModal(true)}
                isLast
              />
            )}
          </ProfileSection>

          <ProfileSection title="Preferences">
            <ProfileRow
              icon="settings-outline"
              iconColor={theme.brandDeepGreen}
              title="Settings"
              subtitle="Appearance, preferences, prayer times and more"
              showChevron
              onPress={() => navigation.navigate('Settings')}
              isLast
            />
          </ProfileSection>

          <SupportSection />
        </ScrollView>
      </View>

      <LoginModal
        visible={showLoginModal}
        onClose={() => setShowLoginModal(false)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 8,
  },
  headerTitle: {
    fontFamily: 'Unbounded-Bold',
    fontSize: 28,
    letterSpacing: -0.4,
  },
  scrollContent: {
    paddingTop: 12,
  },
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
  groupedCard: {
    marginHorizontal: 16,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  rowWrapper: {
    position: 'relative',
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
  separator: {
    position: 'absolute',
    bottom: 0,
    left: 57,
    right: 0,
    height: StyleSheet.hairlineWidth,
  },
});
