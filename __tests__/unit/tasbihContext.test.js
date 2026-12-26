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
      <Text testID="pocket">{String(tasbih.pocketMode)}</Text>
      <Text testID="sound">{String(tasbih.soundEnabled)}</Text>
      <Text testID="haptics">{String(tasbih.hapticsEnabled)}</Text>
      <Button title="increment" onPress={tasbih.increment} />
      <Button title="target" onPress={() => tasbih.setTarget(41)} />
      <Button title="infinite" onPress={() => tasbih.setTarget(null)} />
      <Button title="material" onPress={() => tasbih.setMaterial('olive-wood')} />
      <Button title="vertical" onPress={() => tasbih.setOrientation('vertical')} />
      <Button title="dhikr" onPress={() => tasbih.setDhikr('la-ilaha-illallah')} />
      <Button title="pocket" onPress={() => tasbih.setPocketMode(true)} />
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

  it('restores persisted state and persists counter, daily total, orientation, and dhikr changes', async () => {
    await AsyncStorage.setItem(
      TASBIH_STORAGE_KEY,
      JSON.stringify({
        count: 32,
        target: 33,
        material: 'emerald-jade',
        orientation: 'horizontal',
        dhikrId: 'subhanallah',
        dailyTotal: 32,
        dailyDate: getTodayDateKey(),
        pocketMode: false,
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
    fireEvent.press(getByText('target'));
    fireEvent.press(getByText('material'));
    fireEvent.press(getByText('vertical'));
    fireEvent.press(getByText('pocket'));
    fireEvent.press(getByText('sound'));
    fireEvent.press(getByText('haptics'));

    await waitFor(() => {
      expect(getByTestId('count').props.children).toBe('33');
      expect(getByTestId('dailyTotal').props.children).toBe('33');
      expect(getByTestId('target').props.children).toBe('41');
      expect(getByTestId('material').props.children).toBe('olive-wood');
      expect(getByTestId('orientation').props.children).toBe('vertical');
      expect(getByTestId('pocket').props.children).toBe('true');
      expect(getByTestId('sound').props.children).toBe('true');
      expect(getByTestId('haptics').props.children).toBe('false');
    });

    await waitFor(async () => {
      const stored = JSON.parse(await AsyncStorage.getItem(TASBIH_STORAGE_KEY));
      expect(stored).toMatchObject({
        count: 33,
        dailyTotal: 33,
        target: 41,
        material: 'olive-wood',
        orientation: 'vertical',
        pocketMode: true,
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
      expect(getByTestId('material').props.children).toBe('olive-wood');
    });
  });

  it('switches dhikr preset and supports unlimited target', async () => {
    const { getByTestId, getByText } = render(
      <TasbihProvider>
        <TasbihProbe />
      </TasbihProvider>
    );

    await waitFor(() => expect(getByTestId('ready').props.children).toBe('true'));
    fireEvent.press(getByText('dhikr'));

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
