import { Platform, Vibration } from 'react-native';

const TENSION_DURATIONS_MS = [6, 8, 10];

/**
 * Fires subtle progressive micro-rumble ticks as the user drags a bead
 * through magnetic resistance thresholds.
 *
 * @param {number} stepIndex - 0, 1, or 2
 * @param {boolean} enabled - Whether haptics are enabled in settings
 */
export function triggerMagneticTension(stepIndex, enabled = true) {
  if (!enabled) return;
  const duration = TENSION_DURATIONS_MS[stepIndex];
  if (!duration) return;
  Vibration.vibrate?.(duration);
}

/**
 * Fires a crisp two-stage magnetic break-and-snap release haptic at the
 * exact collision/release moment.
 *
 * @param {boolean} isMilestone - True when the count reaches the active target
 * @param {boolean} enabled - Whether haptics are enabled in settings
 */
export function triggerMagneticRelease(isMilestone = false, enabled = true) {
  if (!enabled) return;
  if (Platform.OS === 'android') {
    Vibration.vibrate?.(
      isMilestone
        ? [0, 12, 28, 36, 30, 18]
        : [0, 8, 22, 26]
    );
    return;
  }
  Vibration.vibrate?.(isMilestone ? 45 : 14);
}
