import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.reckip.pass',
  appName: 'RecKip Pass',
  webDir: 'dist',
  android: { backgroundColor: '#0B0F19', allowMixedContent: false },
  ios: {
    backgroundColor: '#0B0F19',
    contentInset: 'never',
    // Firebase sign-in plugin is added on iPhone once GoogleService-Info.plist is in place (same as RecKip Spend)
    includePlugins: ['@capacitor-firebase/authentication', '@capacitor/clipboard', '@capacitor/filesystem', '@capacitor/share', '@capgo/capacitor-native-biometric'],
  },
  plugins: {
    SystemBars: { insetsHandling: 'css', initialViewportFitValueHint: 'cover' },
    // Native Google sign-in on Android; the Firebase JS SDK then signs in with the returned token.
    FirebaseAuthentication: { skipNativeAuth: true, providers: ['google.com'] },
  },
};

export default config;
