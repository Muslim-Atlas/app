import { Platform, Vibration } from 'react-native';

const TENSION_DURATIONS_MS = [6, 8, 10];
const HOLD_RUMBLE_DURATION_MS = 7;
const HOLD_RUMBLE_INTERVAL_MS = 95;

let holdRumbleTimer = null;

/**
 * Starts a gentle continuous rumble while the user holds the center bead.
 * Safe to call repeatedly; always clears any previous interval first.
 *
 * @param {boolean} enabled - Whether haptics are enabled in settings
 */
export function startHoldRumble(enabled = true) {
  stopHoldRumble();
  if (!enabled) return;
  Vibration.vibrate?.(HOLD_RUMBLE_DURATION_MS);
  holdRumbleTimer = setInterval(() => {
    Vibration.vibrate?.(HOLD_RUMBLE_DURATION_MS);
  }, HOLD_RUMBLE_INTERVAL_MS);
}

/**
 * Stops the continuous hold rumble cleanly.
 */
export function stopHoldRumble() {
  if (holdRumbleTimer !== null) {
    clearInterval(holdRumbleTimer);
    holdRumbleTimer = null;
  }
}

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
 * Fires a crisp magnetic break-and-snap release haptic at the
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
        ? [0, 12, 28, 28]
        : [0, 10]
    );
    return;
  }
  Vibration.vibrate?.(isMilestone ? 45 : 14);
}
