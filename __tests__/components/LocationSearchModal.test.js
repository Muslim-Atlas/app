import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import LocationSearchModal from '../../src/components/LocationSearchModal';

jest.mock('../../src/context/ThemeContext', () => ({
  useTheme: () => ({
    theme: {
      mode: 'light',
      background: '#F8FAFC',
      card: '#FFFFFF',
      border: '#E2E8F0',
      chipBg: '#F1F5F9',
      text: '#0F172A',
      subText: '#64748B',
      primary: '#059669',
    },
  }),
}));

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }) => <>{children}</>,
}));

jest.mock('@expo/vector-icons', () => ({
  Ionicons: () => null,
  MaterialCommunityIcons: () => null,
}));

describe('LocationSearchModal', () => {
  it('renders the Your Location row at the top without using the word GPS', () => {
    const onSelectCurrentLocation = jest.fn();
    const { getByTestId, getByText, queryByText } = render(
      <LocationSearchModal
        visible={true}
        onClose={jest.fn()}
        onSelect={jest.fn()}
        onSelectCurrentLocation={onSelectCurrentLocation}
      />
    );

    expect(getByText('Your Location')).toBeTruthy();
    expect(queryByText(/GPS/i)).toBeNull();
    fireEvent.press(getByTestId('your-location-option'));
    expect(onSelectCurrentLocation).toHaveBeenCalledTimes(1);
  });

  it('does not render Your Location row when onSelectCurrentLocation is omitted', () => {
    const { queryByTestId } = render(
      <LocationSearchModal
        visible={true}
        onClose={jest.fn()}
        onSelect={jest.fn()}
      />
    );

    expect(queryByTestId('your-location-option')).toBeNull();
  });
});
