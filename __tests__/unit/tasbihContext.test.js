import React from 'react';
import { Button, Text } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { TASBIH_STORAGE_KEY, TasbihProvider, useTasbih } from '../../src/context/TasbihContext';

function TasbihProbe() {
  const tasbih = useTasbih();
  return (
    <>
      <Text testID="ready">{String(tasbih.isReady)}</Text>
      <Text testID="count">{String(tasbih.count)}</Text>
      <Text testID="target">{String(tasbih.target)}</Text>
      <Text testID="material">{tasbih.material}</Text>
      <Text testID="pocket">{String(tasbih.pocketMode)}</Text>
      <Text testID="sound">{String(tasbih.soundEnabled)}</Text>
      <Text testID="haptics">{String(tasbih.hapticsEnabled)}</Text>
      <Button title="increment" onPress={tasbih.increment} />
      <Button title="target" onPress={() => tasbih.setTarget(41)} />
      <Button title="material" onPress={() => tasbih.setMaterial('olive-wood')} />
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

  it('restores persisted state and persists counter and preference changes', async () => {
    await AsyncStorage.setItem(TASBIH_STORAGE_KEY, JSON.stringify({
      count: 32,
      target: 33,
      material: 'emerald-jade',
      pocketMode: false,
      soundEnabled: false,
      hapticsEnabled: true,
    }));

    const { getByTestId, getByText } = render(
      <TasbihProvider>
        <TasbihProbe />
      </TasbihProvider>
    );

    await waitFor(() => expect(getByTestId('ready').props.children).toBe('true'));
    expect(getByTestId('count').props.children).toBe('32');

    fireEvent.press(getByText('increment'));
    fireEvent.press(getByText('target'));
    fireEvent.press(getByText('material'));
    fireEvent.press(getByText('pocket'));
    fireEvent.press(getByText('sound'));
    fireEvent.press(getByText('haptics'));

    await waitFor(() => {
      expect(getByTestId('count').props.children).toBe('33');
      expect(getByTestId('target').props.children).toBe('41');
      expect(getByTestId('material').props.children).toBe('olive-wood');
      expect(getByTestId('pocket').props.children).toBe('true');
      expect(getByTestId('sound').props.children).toBe('true');
      expect(getByTestId('haptics').props.children).toBe('false');
    });

    await waitFor(async () => {
      const stored = JSON.parse(await AsyncStorage.getItem(TASBIH_STORAGE_KEY));
      expect(stored).toMatchObject({
        count: 33,
        target: 41,
        material: 'olive-wood',
        pocketMode: true,
        soundEnabled: true,
        hapticsEnabled: false,
      });
    });
  });

  it('resets only the active count and leaves settings in place', async () => {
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
      expect(getByTestId('target').props.children).toBe('41');
      expect(getByTestId('material').props.children).toBe('olive-wood');
    });
  });
});
