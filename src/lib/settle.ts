import { LayoutAnimation, Platform } from 'react-native';
import { isStill } from './still';

/** Call just before a change that adds, removes or moves rows: on phones the rest slides into place instead of jumping. */
export const settle = () => {
  if (Platform.OS !== 'web' && !isStill()) LayoutAnimation.configureNext(LayoutAnimation.create(220, 'easeInEaseOut', 'opacity'));
};
