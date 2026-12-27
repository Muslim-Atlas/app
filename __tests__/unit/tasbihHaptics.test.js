import { Platform, Vibration } from 'react-native';
import {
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
    Platform.OS = originalOS;
    vibrateSpy.mockRestore();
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
    it('fires Android two-stage pattern for normal and milestone releases', () => {
      Platform.OS = 'android';

      triggerMagneticRelease(false, true);
      triggerMagneticRelease(true, true);

      expect(vibrateSpy).toHaveBeenNthCalledWith(1, [0, 8, 22, 26]);
      expect(vibrateSpy).toHaveBeenNthCalledWith(2, [0, 12, 28, 36, 30, 18]);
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
