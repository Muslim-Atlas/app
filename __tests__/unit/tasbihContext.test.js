import React from 'react';
import { Button, Text } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { TASBIH_STORAGE_KEY, TasbihProvider, useTasbih } from '../../src/context/TasbihContext';
import { getTodayDateKey } from '../../src/utils/tasbihCounter';

function TasbihProbe() {
  const tasbih = useTasbih();
  return (
    <>
      <Text testID="ready">{String(tasbih.isReady)}</Text>
      <Text testID="count">{String(tasbih.count)}</Text>
      <Text testID="dailyTotal">{String(tasbih.dailyTotal)}</Text>
      <Text testID="target">{String(tasbih.target)}</Text>
      <Text testID="material">{tasbih.material}</Text>
      <Text testID="orientation">{tasbih.orientation}</Text>
      <Text testID="dhikrId">{tasbih.dhikrId}</Text>
      <Text testID="voice">{String(tasbih.voiceMode)}</Text>
      <Text testID="sound">{String(tasbih.soundEnabled)}</Text>
      <Text testID="haptics">{String(tasbih.hapticsEnabled)}</Text>
      <Button title="increment" onPress={tasbih.increment} />
      <Button title="target" onPress={() => tasbih.setTarget(41)} />
      <Button title="infinite" onPress={() => tasbih.setTarget(null)} />
      <Button title="material" onPress={() => tasbih.setMaterial('amber')} />
      <Button title="vertical" onPress={() => tasbih.setOrientation('vertical')} />
      <Button title="dhikr-akbar" onPress={() => tasbih.setDhikr('allahu-akbar')} />
      <Button title="dhikr-tahlil" onPress={() => tasbih.setDhikr('la-ilaha-illallah')} />
      <Button title="voice-off" onPress={() => tasbih.setVoiceMode(false)} />
      <Button title="sound" onPress={() => tasbih.setSoundEnabled(true)} />
      <Button title="haptics" onPress={() => tasbih.setHapticsEnabled(false)} />
      <Button title="reset" onPress={tasbih.reset} />
    </>
  );
}

describe('TasbihContext', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    jest.clearAllMocks();
  });

  it('restores persisted state and persists counter, daily total, material, orientation, and voiceMode changes', async () => {
    await AsyncStorage.setItem(
      TASBIH_STORAGE_KEY,
      JSON.stringify({
        count: 32,
        target: 33,
        material: 'olive',
        orientation: 'horizontal',
        dhikrId: 'subhanallah',
        dailyTotal: 32,
        dailyDate: getTodayDateKey(),
        voiceMode: true,
        soundEnabled: false,
        hapticsEnabled: true,
      })
    );

    const { getByTestId, getByText } = render(
      <TasbihProvider>
        <TasbihProbe />
      </TasbihProvider>
    );

    await waitFor(() => expect(getByTestId('ready').props.children).toBe('true'));
    expect(getByTestId('count').props.children).toBe('32');
    expect(getByTestId('dailyTotal').props.children).toBe('32');

    fireEvent.press(getByText('increment'));
    // Second press hits hard stop at 33 so count stays 33
    fireEvent.press(getByText('increment'));
    fireEvent.press(getByText('target'));
    fireEvent.press(getByText('material'));
    fireEvent.press(getByText('vertical'));
    fireEvent.press(getByText('voice-off'));
    fireEvent.press(getByText('sound'));
    fireEvent.press(getByText('haptics'));

    await waitFor(() => {
      expect(getByTestId('count').props.children).toBe('33');
      expect(getByTestId('dailyTotal').props.children).toBe('33');
      expect(getByTestId('target').props.children).toBe('41');
      expect(getByTestId('material').props.children).toBe('amber');
      expect(getByTestId('orientation').props.children).toBe('vertical');
      expect(getByTestId('voice').props.children).toBe('false');
      expect(getByTestId('sound').props.children).toBe('true');
      expect(getByTestId('haptics').props.children).toBe('false');
    });

    await waitFor(async () => {
      const stored = JSON.parse(await AsyncStorage.getItem(TASBIH_STORAGE_KEY));
      expect(stored).toMatchObject({
        count: 33,
        dailyTotal: 33,
        target: 41,
        material: 'amber',
        orientation: 'vertical',
        voiceMode: false,
        soundEnabled: true,
        hapticsEnabled: false,
      });
    });
  });

  it('resets only the active count and leaves daily total and settings in place', async () => {
    const { getByTestId, getByText } = render(
      <TasbihProvider>
        <TasbihProbe />
      </TasbihProvider>
    );

    await waitFor(() => expect(getByTestId('ready').props.children).toBe('true'));
    fireEvent.press(getByText('target'));
    fireEvent.press(getByText('material'));
    fireEvent.press(getByText('increment'));
    fireEvent.press(getByText('reset'));

    await waitFor(() => {
      expect(getByTestId('count').props.children).toBe('0');
      expect(getByTestId('dailyTotal').props.children).toBe('1');
      expect(getByTestId('target').props.children).toBe('41');
      expect(getByTestId('material').props.children).toBe('amber');
    });
  });

  it('switches dhikr presets with exact targets and supports unlimited target', async () => {
    const { getByTestId, getByText } = render(
      <TasbihProvider>
        <TasbihProbe />
      </TasbihProvider>
    );

    await waitFor(() => expect(getByTestId('ready').props.children).toBe('true'));
    fireEvent.press(getByText('dhikr-akbar'));

    await waitFor(() => {
      expect(getByTestId('dhikrId').props.children).toBe('allahu-akbar');
      expect(getByTestId('target').props.children).toBe('34');
    });

    fireEvent.press(getByText('dhikr-tahlil'));
    await waitFor(() => {
      expect(getByTestId('dhikrId').props.children).toBe('la-ilaha-illallah');
      expect(getByTestId('target').props.children).toBe('99');
    });

    fireEvent.press(getByText('infinite'));
    await waitFor(() => {
      expect(getByTestId('target').props.children).toBe('null');
    });
  });
});
