import React from 'react';
import { Text, View } from 'react-native';
import { render, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  ThemeProvider,
  useTheme,
  lightTheme,
  darkTheme,
} from '../../src/context/ThemeContext';

const EXPECTED_BRAND_TOKENS = {
  brandLightGreen: '#9DD1A1',
  brandEmerald: '#0E8953',
  brandDeepGreen: '#0E6B4E',
  brandForestInk: '#0B2E20',
  brandSky: '#75C5EA',
  prayerCardGradient: ['#58805B', '#507854', '#486F4C'],
  prayerCardPillBg: 'rgba(11,46,32,0.16)',
  prayerCardActiveBg: 'rgba(11,46,32,0.22)',
};

function ThemeProbe() {
  const { theme } = useTheme();
  return (
    <View>
      <Text testID="mode">{theme.mode}</Text>
      <Text testID="card">{theme.card}</Text>
      <Text testID="brand-emerald">{theme.brandEmerald}</Text>
      <Text testID="brand-sky">{theme.brandSky}</Text>
      <Text testID="gradient">{theme.prayerCardGradient.join(',')}</Text>
      <Text testID="pill-bg">{theme.prayerCardPillBg}</Text>
      <Text testID="active-bg">{theme.prayerCardActiveBg}</Text>
    </View>
  );
}

describe('ThemeContext brand tokens (MA-34)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('defines Design Pack 1 v6 logo brand tokens on both lightTheme and darkTheme', () => {
    expect(lightTheme).toMatchObject(EXPECTED_BRAND_TOKENS);
    expect(darkTheme).toMatchObject(EXPECTED_BRAND_TOKENS);
  });

  it('uses #ffffff card in light mode and #12261C card in dark mode with brand sage light utility cards', () => {
    expect(lightTheme.card.toLowerCase()).toBe('#ffffff');
    expect(darkTheme.card).toBe('#12261C');
    expect(lightTheme.utilityCardBg).toBe('#D8EDD9');
    expect(lightTheme.utilityCardBorder).toBe('#C2E1C5');
    expect(lightTheme.utilityCardText).toBe('#0B2E20');
    expect(darkTheme.utilityCardBg).toBe('#12261C');
    expect(darkTheme.utilityCardBorder).toBe('#334155');
    expect(darkTheme.utilityCardText).toBe('#f8fafc');

    for (const key of [
      'background',
      'text',
      'subText',
      'border',
      'tint',
      'primary',
      'danger',
      'chipBg',
      'chipText',
      'modalBackdrop',
      'mapboxStyle',
    ]) {
      expect(lightTheme[key]).toBeDefined();
      expect(darkTheme[key]).toBeDefined();
    }
  });

  it('exposes universal brand tokens via ThemeProvider in light mode', async () => {
    AsyncStorage.getItem.mockResolvedValueOnce('light');

    const { getByTestId } = render(
      <ThemeProvider>
        <ThemeProbe />
      </ThemeProvider>
    );

    await waitFor(() => {
      expect(getByTestId('mode').props.children).toBe('light');
    });

    expect(getByTestId('card').props.children.toLowerCase()).toBe('#ffffff');
    expect(getByTestId('brand-emerald').props.children).toBe('#0E8953');
    expect(getByTestId('brand-sky').props.children).toBe('#75C5EA');
    expect(getByTestId('gradient').props.children).toBe('#58805B,#507854,#486F4C');
    expect(getByTestId('pill-bg').props.children).toBe('rgba(11,46,32,0.16)');
    expect(getByTestId('active-bg').props.children).toBe('rgba(11,46,32,0.22)');
  });

  it('exposes #12261C card and identical prayer card brand tokens in dark mode', async () => {
    AsyncStorage.getItem.mockResolvedValueOnce('dark');

    const { getByTestId } = render(
      <ThemeProvider>
        <ThemeProbe />
      </ThemeProvider>
    );

    await waitFor(() => {
      expect(getByTestId('mode').props.children).toBe('dark');
    });

    expect(getByTestId('card').props.children).toBe('#12261C');
    expect(getByTestId('brand-emerald').props.children).toBe('#0E8953');
    expect(getByTestId('gradient').props.children).toBe('#58805B,#507854,#486F4C');
    expect(getByTestId('pill-bg').props.children).toBe('rgba(11,46,32,0.16)');
    expect(getByTestId('active-bg').props.children).toBe('rgba(11,46,32,0.22)');
  });
});
