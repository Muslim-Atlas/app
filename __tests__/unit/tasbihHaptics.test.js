import { Platform, Vibration } from 'react-native';
import {
  startHoldRumble,
  stopHoldRumble,
  triggerMagneticRelease,
  triggerMagneticTension,
} from '../../src/utils/tasbihHaptics';

describe('tasbihHaptics', () => {
  const originalOS = Platform.OS;
  let vibrateSpy;

  beforeEach(() => {
    vibrateSpy = jest.spyOn(Vibration, 'vibrate').mockImplementation(() => {});
  });

  afterEach(() => {
    stopHoldRumble();
    Platform.OS = originalOS;
    vibrateSpy.mockRestore();
    jest.useRealTimers();
  });

  describe('startHoldRumble / stopHoldRumble', () => {
    it('fires periodic gentle rumble pulses while held and stops cleanly', () => {
      jest.useFakeTimers();

      startHoldRumble(true);
      expect(vibrateSpy).toHaveBeenCalledTimes(1);
      expect(vibrateSpy).toHaveBeenLastCalledWith(7);

      jest.advanceTimersByTime(190);
      expect(vibrateSpy).toHaveBeenCalledTimes(3);

      stopHoldRumble();
      jest.advanceTimersByTime(300);
      expect(vibrateSpy).toHaveBeenCalledTimes(3);
    });

    it('does nothing when disabled', () => {
      jest.useFakeTimers();
      startHoldRumble(false);
      jest.advanceTimersByTime(200);
      expect(vibrateSpy).not.toHaveBeenCalled();
    });
  });

  describe('triggerMagneticTension', () => {
    it('fires progressive micro-rumble durations for steps 0, 1, 2', () => {
      triggerMagneticTension(0, true);
      triggerMagneticTension(1, true);
      triggerMagneticTension(2, true);

      expect(vibrateSpy).toHaveBeenNthCalledWith(1, 6);
      expect(vibrateSpy).toHaveBeenNthCalledWith(2, 8);
      expect(vibrateSpy).toHaveBeenNthCalledWith(3, 10);
    });

    it('does nothing when disabled or stepIndex is out of range', () => {
      triggerMagneticTension(0, false);
      triggerMagneticTension(5, true);
      triggerMagneticTension(-1, true);

      expect(vibrateSpy).not.toHaveBeenCalled();
    });
  });

  describe('triggerMagneticRelease', () => {
    it('fires Android shortened pattern for normal and milestone releases', () => {
      Platform.OS = 'android';

      triggerMagneticRelease(false, true);
      triggerMagneticRelease(true, true);

      expect(vibrateSpy).toHaveBeenNthCalledWith(1, [0, 10]);
      expect(vibrateSpy).toHaveBeenNthCalledWith(2, [0, 12, 28, 28]);
    });

    it('fires iOS pulse duration for normal and milestone releases', () => {
      Platform.OS = 'ios';

      triggerMagneticRelease(false, true);
      triggerMagneticRelease(true, true);

      expect(vibrateSpy).toHaveBeenNthCalledWith(1, 14);
      expect(vibrateSpy).toHaveBeenNthCalledWith(2, 45);
    });

    it('does nothing when disabled', () => {
      Platform.OS = 'android';
      triggerMagneticRelease(false, false);
      triggerMagneticRelease(true, false);

      expect(vibrateSpy).not.toHaveBeenCalled();
    });
  });
});
