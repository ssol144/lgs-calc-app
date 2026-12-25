const fs = require('fs');
const path = require('path');

// google-services.json이 없으면 Firebase 네이티브 초기화가 불가능하므로 로그인 플러그인을 빼고 빌드한다.
const hasFirebase = fs.existsSync(path.join(__dirname, 'android/app/google-services.json'));

module.exports = {
  appId: 'com.seonyoung.lgscalc',
  appName: '경량벽체 물량계산',
  webDir: 'www',
  android: {
    includePlugins: ['@capacitor/app', '@capacitor/camera', '@capacitor/clipboard', '@capacitor/filesystem', '@capacitor/screen-orientation', '@capacitor/share', '@capacitor/toast', ...(hasFirebase ? ['@capacitor-firebase/authentication'] : [])],
  },
  plugins: {
    FirebaseAuthentication: { skipNativeAuth: true, providers: ['google.com'] },
  },
};
