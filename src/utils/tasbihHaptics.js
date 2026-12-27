import { Platform, Vibration } from 'react-native';

const HOLD_ONSET_ANDROID_MS = 24;
const HOLD_ONSET_IOS_MS = 10;
const HOLD_PULSE_DELAY_MS = 260;
const HOLD_PULSE_DURATION_MS = 10;
const HOLD_PULSE_INTERVAL_MS = 220;

let holdRumbleDelayTimer = null;
let holdRumbleTimer = null;

/**
 * Starts a subtle sustained hold vibration on drag/hold onset.
 * If held past 260ms, follows with a gentle low-frequency pulse.
 * Safe to call repeatedly; always clears any previous timers first.
 *
 * @param {boolean} enabled - Whether haptics are enabled in settings
 */
export function startHoldRumble(enabled = true) {
  stopHoldRumble();
  if (!enabled) return;
  const onsetMs = Platform.OS === 'android' ? HOLD_ONSET_ANDROID_MS : HOLD_ONSET_IOS_MS;
  Vibration.vibrate?.(onsetMs);
  holdRumbleDelayTimer = setTimeout(() => {
    holdRumbleDelayTimer = null;
    Vibration.vibrate?.(HOLD_PULSE_DURATION_MS);
    holdRumbleTimer = setInterval(() => {
      Vibration.vibrate?.(HOLD_PULSE_DURATION_MS);
    }, HOLD_PULSE_INTERVAL_MS);
  }, HOLD_PULSE_DELAY_MS);
}

/**
 * Stops the hold vibration and cancels any active OS vibration cleanly.
 */
export function stopHoldRumble() {
  if (holdRumbleDelayTimer !== null) {
    clearTimeout(holdRumbleDelayTimer);
    holdRumbleDelayTimer = null;
  }
  if (holdRumbleTimer !== null) {
    clearInterval(holdRumbleTimer);
    holdRumbleTimer = null;
  }
  Vibration.cancel?.();
}

/**
 * Retained as a clean no-op to avoid choppy staccato drag ticks.
 *
 * @param {number} _stepIndex - Unused legacy threshold index
 * @param {boolean} _enabled - Unused legacy enabled flag
 */
export function triggerMagneticTension(_stepIndex, _enabled = true) {
  // Intentionally silent for a smoother hold-then-release feel.
}

/**
 * Fires a subtle, decisive magnetic release haptic at the
 * exact collision/release moment.
 *
 * @param {boolean} isMilestone - True when the count reaches the active target
 * @param {boolean} enabled - Whether haptics are enabled in settings
 */
export function triggerMagneticRelease(isMilestone = false, enabled = true) {
  if (!enabled) return;
  if (!isMilestone) {
    Vibration.vibrate?.(12);
    return;
  }
  if (Platform.OS === 'android') {
    Vibration.vibrate?.([0, 10, 26, 20]);
    return;
  }
  Vibration.vibrate?.(24);
}
