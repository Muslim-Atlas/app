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
  let cancelSpy;

  beforeEach(() => {
    vibrateSpy = jest.spyOn(Vibration, 'vibrate').mockImplementation(() => {});
    cancelSpy = jest.spyOn(Vibration, 'cancel').mockImplementation(() => {});
  });

  afterEach(() => {
    stopHoldRumble();
    Platform.OS = originalOS;
    vibrateSpy.mockRestore();
    cancelSpy.mockRestore();
    jest.useRealTimers();
  });

  describe('startHoldRumble / stopHoldRumble', () => {
    it('fires a gentle sustained hold onset and low-frequency pulse after 260ms on Android', () => {
      jest.useFakeTimers();
      Platform.OS = 'android';

      startHoldRumble(true);
      expect(vibrateSpy).toHaveBeenCalledTimes(1);
      expect(vibrateSpy).toHaveBeenLastCalledWith(24);

      jest.advanceTimersByTime(259);
      expect(vibrateSpy).toHaveBeenCalledTimes(1);

      jest.advanceTimersByTime(1);
      expect(vibrateSpy).toHaveBeenCalledTimes(2);
      expect(vibrateSpy).toHaveBeenLastCalledWith(10);

      jest.advanceTimersByTime(220);
      expect(vibrateSpy).toHaveBeenCalledTimes(3);
      expect(vibrateSpy).toHaveBeenLastCalledWith(10);

      stopHoldRumble();
      expect(cancelSpy).toHaveBeenCalled();
      jest.advanceTimersByTime(500);
      expect(vibrateSpy).toHaveBeenCalledTimes(3);
    });

    it('uses softer onset duration on iOS', () => {
      jest.useFakeTimers();
      Platform.OS = 'ios';

      startHoldRumble(true);
      expect(vibrateSpy).toHaveBeenCalledTimes(1);
      expect(vibrateSpy).toHaveBeenLastCalledWith(10);
    });

    it('does nothing when disabled', () => {
      jest.useFakeTimers();
      startHoldRumble(false);
      jest.advanceTimersByTime(500);
      expect(vibrateSpy).not.toHaveBeenCalled();
    });
  });

  describe('triggerMagneticTension', () => {
    it('is a clean no-op for smooth hold-then-release feel', () => {
      triggerMagneticTension(0, true);
      triggerMagneticTension(1, true);
      triggerMagneticTension(2, true);
      triggerMagneticTension(0, false);

      expect(vibrateSpy).not.toHaveBeenCalled();
    });
  });

  describe('triggerMagneticRelease', () => {
    it('fires subtle single tap for normal release and Android pattern for milestone', () => {
      Platform.OS = 'android';

      triggerMagneticRelease(false, true);
      triggerMagneticRelease(true, true);

      expect(vibrateSpy).toHaveBeenNthCalledWith(1, 12);
      expect(vibrateSpy).toHaveBeenNthCalledWith(2, [0, 10, 26, 20]);
    });

    it('fires subtle pulse duration for normal and milestone releases on iOS', () => {
      Platform.OS = 'ios';

      triggerMagneticRelease(false, true);
      triggerMagneticRelease(true, true);

      expect(vibrateSpy).toHaveBeenNthCalledWith(1, 12);
      expect(vibrateSpy).toHaveBeenNthCalledWith(2, 24);
    });

    it('does nothing when disabled', () => {
      Platform.OS = 'android';
      triggerMagneticRelease(false, false);
      triggerMagneticRelease(true, false);

      expect(vibrateSpy).not.toHaveBeenCalled();
    });
  });
});
