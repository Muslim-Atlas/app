import React, { useCallback, useMemo } from 'react';
import {
  StyleSheet,
  View,
  Text,
  Image,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import BottomSheet, { BottomSheetFlatList } from '@gorhom/bottom-sheet';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeContext';
import { usePreferences } from '../context/PreferencesContext';
import { formatDuration } from '../utils/formatDuration';

const SNAP_POINTS = ['12%', '45%', '90%'];

function getPlacePhotoUrl(item) {
  const apiKey = process.env.EXPO_PUBLIC_GOOGLE_PLACES_API_KEY;
  if (item?.photos?.[0]?.name) {
    return `https://places.googleapis.com/v1/${item.photos[0].name}/media?maxWidthPx=200&key=${apiKey}`;
  }
  if (item?.photos?.[0]?.photo_reference) {
    return `https://maps.googleapis.com/maps/api/place/photo?maxwidth=200&photo_reference=${item.photos[0].photo_reference}&key=${apiKey}`;
  }
  return null;
}

function getPlaceCountLabel(count, activeCategory) {
  if (activeCategory === 'food') {
    return count === 1 ? '1 halal eatery' : `${count} halal eateries`;
  }
  return count === 1 ? '1 mosque' : `${count} mosques`;
}

const PlaceRow = React.memo(function PlaceRow({
  item,
  activeCategory,
  onSelectPlace,
  formatDistance,
  theme,
}) {
  const distMeters = item.distMeters;
  const distText = formatDistance(distMeters);
  const walkMins = distMeters && !isNaN(distMeters) ? Math.round(distMeters / 80) : null;
  const photoUrl = getPlacePhotoUrl(item);

  const handlePress = useCallback(() => {
    onSelectPlace?.(item);
  }, [onSelectPlace, item]);

  return (
    <TouchableOpacity
      style={[
        styles.placeCard,
        { backgroundColor: theme.card, borderBottomColor: theme.border },
      ]}
      onPress={handlePress}
      activeOpacity={0.7}
    >
      {photoUrl ? (
        <Image source={{ uri: photoUrl }} style={[styles.placeImage, { backgroundColor: theme.chipBg }]} />
      ) : (
        <View style={[styles.placeImagePlaceholder, { backgroundColor: theme.chipBg }]}>
          <MaterialCommunityIcons
            name={activeCategory === 'food' ? 'silverware-fork-knife' : 'mosque'}
            size={24}
            color={theme.text}
          />
        </View>
      )}

      <View style={styles.placeInfo}>
        <Text style={[styles.placeName, { color: theme.text }]} numberOfLines={1}>
          {item.displayName?.text || item.name}
        </Text>
        <Text style={[styles.placeRating, { color: theme.primary }]}>
          <Ionicons name="star" size={14} color="#fbc02d" />{' '}
          {item.rating ? item.rating.toFixed(1) : 'New'}
        </Text>
        {item.formattedAddress ? (
          <Text style={[styles.placeAddress, { color: theme.subText }]} numberOfLines={1}>
            {item.formattedAddress}
          </Text>
        ) : null}
        {item.regularOpeningHours?.openNow === false ? (
          <Text style={styles.closedText}>Closed</Text>
        ) : null}
      </View>

      <View style={styles.placeMetrics}>
        <Text style={[styles.placeWalk, { color: theme.text }]}>
          {walkMins != null ? formatDuration(walkMins, { compact: true, maxUnits: 2 }) : '—'}
        </Text>
        <Text style={[styles.placeDist, { color: theme.subText }]}>{distText}</Text>
      </View>
    </TouchableOpacity>
  );
});

const PlacesListBottomSheet = React.forwardRef(function PlacesListBottomSheet(
  {
    places = [],
    activeCategory = 'mosque',
    isLoading = false,
    isRefreshing = false,
    onRefresh,
    onSelectPlace,
    onSearchWiderArea,
    onLoadMore,
    fetchCount = 0,
    initialIndex = 0,
    onChange,
  },
  ref
) {
  const insets = useSafeAreaInsets();
  const { theme } = useTheme();
  const { formatDistance } = usePreferences();

  const countLabel = useMemo(
    () => getPlaceCountLabel(places.length, activeCategory),
    [places.length, activeCategory]
  );

  const keyExtractor = useCallback(
    (item, index) => String(item?.id ?? item?.place_id ?? index),
    []
  );

  const renderItem = useCallback(
    ({ item }) => (
      <PlaceRow
        item={item}
        activeCategory={activeCategory}
        onSelectPlace={onSelectPlace}
        formatDistance={formatDistance}
        theme={theme}
      />
    ),
    [activeCategory, onSelectPlace, formatDistance, theme]
  );

  const renderEmptyComponent = useCallback(() => {
    if (isLoading) {
      return (
        <View style={styles.emptyContainer}>
          <ActivityIndicator size="large" color={theme.primary || '#059669'} />
          <Text style={[styles.emptyTitle, styles.loadingSpacing, { color: theme.text }]}>
            Searching for nearby {activeCategory === 'food' ? 'halal eateries' : 'mosques'}…
          </Text>
        </View>
      );
    }

    return (
      <View style={styles.emptyContainer}>
        <Ionicons
          name="location-outline"
          size={48}
          color={theme.subText}
          style={styles.emptyIcon}
        />
        <Text style={[styles.emptyTitle, { color: theme.text }]}>
          No {activeCategory === 'food' ? 'halal food' : 'mosques'} found nearby
        </Text>
        <Text style={[styles.emptySubtitle, { color: theme.subText }]}>
          Try searching with a wider radius or exploring another location.
        </Text>
        {onSearchWiderArea ? (
          <TouchableOpacity
            style={[styles.widerSearchBtn, { backgroundColor: theme.primary || '#059669' }]}
            onPress={onSearchWiderArea}
            activeOpacity={0.8}
          >
            <Ionicons name="scan-outline" size={16} color="#fff" style={styles.widerSearchIcon} />
            <Text style={styles.widerSearchBtnText}>Search Wider Area (30 km)</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    );
  }, [isLoading, activeCategory, theme, onSearchWiderArea]);

  const renderFooterComponent = useCallback(() => {
    if (activeCategory === 'food') return null;
    if (fetchCount >= 20) return null;
    if (places.length === 0) return null;
    if (!onLoadMore) return null;

    return (
      <View style={styles.loadMoreContainer}>
        <TouchableOpacity
          style={[
            styles.loadMoreButton,
            {
              backgroundColor: theme.mode === 'dark' ? 'rgba(5, 150, 105, 0.2)' : '#D1FAE5',
              borderColor: theme.mode === 'dark' ? '#059669' : '#A7F3D0',
            },
          ]}
          onPress={onLoadMore}
          disabled={isLoading}
          activeOpacity={0.7}
        >
          {isLoading ? (
            <ActivityIndicator size="small" color={theme.primary || '#059669'} />
          ) : (
            <Text style={[styles.loadMoreButtonText, { color: theme.primary || '#059669' }]}>
              Load More Mosques
            </Text>
          )}
        </TouchableOpacity>
      </View>
    );
  }, [activeCategory, fetchCount, places.length, onLoadMore, isLoading, theme]);

  const refreshControl = useMemo(
    () =>
      onRefresh ? (
        <RefreshControl
          refreshing={isRefreshing}
          onRefresh={onRefresh}
          tintColor={theme.primary || '#059669'}
          colors={[theme.primary || '#059669']}
        />
      ) : undefined,
    [onRefresh, isRefreshing, theme.primary]
  );

  const sheetBackgroundStyle = useMemo(
    () => [styles.sheetBackground, { backgroundColor: theme.card }],
    [theme.card]
  );

  const handleIndicatorStyle = useMemo(
    () => [styles.handleIndicator, { backgroundColor: theme.border }],
    [theme.border]
  );

  const contentContainerStyle = useMemo(
    () => [styles.listContent, { paddingBottom: Math.max(insets.bottom, 24) + 24 }],
    [insets.bottom]
  );

  return (
    <BottomSheet
      ref={ref}
      index={initialIndex}
      snapPoints={SNAP_POINTS}
      topInset={insets.top + 68}
      onChange={onChange}
      enablePanDownToClose={false}
      backgroundStyle={sheetBackgroundStyle}
      handleIndicatorStyle={handleIndicatorStyle}
    >
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <Text style={[styles.countText, { color: theme.subText }]}>{countLabel}</Text>
      </View>

      <BottomSheetFlatList
        data={places}
        keyExtractor={keyExtractor}
        renderItem={renderItem}
        contentContainerStyle={contentContainerStyle}
        showsVerticalScrollIndicator={false}
        refreshControl={refreshControl}
        ListEmptyComponent={renderEmptyComponent}
        ListFooterComponent={renderFooterComponent}
      />
    </BottomSheet>
  );
});

const styles = StyleSheet.create({
  sheetBackground: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
  },
  handleIndicator: {
    width: 40,
    height: 4,
    borderRadius: 2,
  },
  header: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
    paddingTop: 2,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  countText: {
    fontSize: 13,
    fontFamily: 'Syne-Bold',
    fontVariant: ['tabular-nums'],
  },
  listContent: {
    flexGrow: 1,
  },
  placeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  placeImage: {
    width: 60,
    height: 60,
    borderRadius: 8,
  },
  placeImagePlaceholder: {
    width: 60,
    height: 60,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  placeInfo: {
    flex: 1,
    paddingHorizontal: 12,
    justifyContent: 'center',
  },
  placeName: {
    fontSize: 16,
    fontFamily: 'Unbounded-Bold',
    letterSpacing: -0.3,
  },
  placeRating: {
    fontSize: 13,
    marginTop: 2,
    fontFamily: 'Syne-Bold',
  },
  placeAddress: {
    fontSize: 13,
    marginTop: 4,
    lineHeight: 18,
  },
  closedText: {
    fontSize: 12,
    fontFamily: 'Syne-Bold',
    color: '#E11D48',
    marginTop: 2,
    textTransform: 'uppercase',
  },
  placeMetrics: {
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  placeWalk: {
    fontSize: 15,
    fontFamily: 'Unbounded-Bold',
    fontVariant: ['tabular-nums'],
  },
  placeDist: {
    fontSize: 13,
    fontFamily: 'Syne-Bold',
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  emptyContainer: {
    paddingVertical: 48,
    paddingHorizontal: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyIcon: {
    marginBottom: 12,
  },
  loadingSpacing: {
    marginTop: 14,
  },
  emptyTitle: {
    fontSize: 17,
    fontFamily: 'Unbounded-Bold',
    textAlign: 'center',
    marginBottom: 8,
  },
  emptySubtitle: {
    fontSize: 14,
    textAlign: 'center',
    marginBottom: 20,
    lineHeight: 20,
  },
  widerSearchBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 24,
    elevation: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
  },
  widerSearchIcon: {
    marginRight: 6,
  },
  widerSearchBtnText: {
    color: '#ffffff',
    fontFamily: 'Unbounded-Bold',
    fontSize: 13,
  },
  loadMoreContainer: {
    paddingVertical: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadMoreButton: {
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 24,
    borderWidth: 1,
  },
  loadMoreButtonText: {
    fontFamily: 'Unbounded-Bold',
    fontSize: 14,
  },
});

export default PlacesListBottomSheet;
