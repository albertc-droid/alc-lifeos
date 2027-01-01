// Reduce Motion, readable at once by any animation (v1.66.0): the phone is asked when the app starts and told of changes.
import { AccessibilityInfo } from 'react-native';

let still = false;
AccessibilityInfo.isReduceMotionEnabled().then((v) => { still = v; }).catch(() => {});
AccessibilityInfo.addEventListener('reduceMotionChanged', (v) => { still = v; });

/** True when the person asked their device for less movement: things then appear in place. */
export const isStill = () => still;
