import { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'ru.a22mail.messenger',
  appName: 'A22 Messenger',
  webDir: 'dist',
  server: {
    androidScheme: 'https'
  },
  android: {
    allowMixedContent: true,
    webSettings: {
      allowMediaCapture: true,
      mediaPlaybackRequiresUserGesture: false,
      domStorageEnabled: true
    }
  }
};

export default config;
