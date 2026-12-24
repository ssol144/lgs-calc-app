// 네이티브(Capacitor)·Firebase 기능을 index.html에서 쓰도록 window.LGS로 노출한다.
// 수정 후 `npm run build`로 www/bridge.js를 다시 만든다.
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { Clipboard } from '@capacitor/clipboard';
import { Toast } from '@capacitor/toast';
import { FirebaseAuthentication } from '@capacitor-firebase/authentication';
import { initializeApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, onAuthStateChanged, GoogleAuthProvider, signInWithPopup, signInWithCredential, signOut } from 'firebase/auth';
import { getFirestore, connectFirestoreEmulator, collection, doc, setDoc, deleteDoc, onSnapshot } from 'firebase/firestore';

const native = Capacitor.isNativePlatform();
const LGS = { native, fb: null, copy: text => Clipboard.write({ string: text }) };

if (native) {
  let last = 0;
  App.addListener('backButton', () => {
    const now = Date.now();
    if (now - last < 2000) return App.exitApp();
    last = now;
    Toast.show({ text: '한 번 더 누르면 종료됩니다', duration: 'short' });
  });
}

const cfg = window.LGS_FIREBASE_CONFIG;
// APK는 google-services.json을 넣고 빌드해야 구글 로그인 플러그인이 포함된다.
if (cfg && (!native || Capacitor.isPluginAvailable('FirebaseAuthentication'))) {
  const app = initializeApp(cfg);
  const auth = getAuth(app);
  const db = getFirestore(app);
  auth.languageCode = 'ko';
  if (cfg.emulator) { // 자동 테스트 전용
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectFirestoreEmulator(db, '127.0.0.1', 8080);
  }
  const ref = (uid, k) => doc(db, 'users', uid, 'data', k);
  const loginWithIdToken = t => signInWithCredential(auth, GoogleAuthProvider.credential(t));
  LGS.fb = {
    onUser: cb => onAuthStateChanged(auth, u => cb(u && { uid: u.uid, email: u.email || '' })),
    loginWithIdToken,
    async login() {
      if (!native) return signInWithPopup(auth, new GoogleAuthProvider());
      const r = await FirebaseAuthentication.signInWithGoogle();
      if (!r.credential || !r.credential.idToken) throw new Error('구글 ID 토큰을 받지 못했습니다');
      return loginWithIdToken(r.credential.idToken);
    },
    async logout() {
      if (native) await FirebaseAuthentication.signOut().catch(() => {});
      await signOut(auth);
    },
    set: (uid, k, data) => setDoc(ref(uid, k), data),
    del: (uid, k) => deleteDoc(ref(uid, k)),
    watch: (uid, cb, err) => onSnapshot(collection(db, 'users', uid, 'data'), s => {
      const docs = {};
      s.docs.forEach(d => { docs[d.id] = d.data(); });
      cb(docs, s.metadata.fromCache);
    }, err),
  };
}
window.LGS = LGS;
