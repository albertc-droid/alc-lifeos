import Constants from 'expo-constants';

/** The app's version from app.json (`expo.version`). Bumped with every update; see CHANGELOG.md. */
export const APP_VERSION: string = Constants.expoConfig?.version ?? '?';
