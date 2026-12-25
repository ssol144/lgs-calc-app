// 네이티브(Capacitor)·Firebase 기능을 index.html에서 쓰도록 window.LGS로 노출한다.
// 수정 후 `npm run build`로 www/bridge.js를 다시 만든다.
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { Clipboard } from '@capacitor/clipboard';
import { Toast } from '@capacitor/toast';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { ScreenOrientation } from '@capacitor/screen-orientation';
import { Share } from '@capacitor/share';
import { Camera } from '@capacitor/camera';
import { FirebaseAuthentication } from '@capacitor-firebase/authentication';
import { initializeApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, onAuthStateChanged, GoogleAuthProvider, signInWithPopup, signInWithCredential, signOut } from 'firebase/auth';
import { getFirestore, connectFirestoreEmulator, collection, doc, getDocs, setDoc, deleteDoc, onSnapshot } from 'firebase/firestore';

const native = Capacitor.isNativePlatform();
// 백업 파일 저장. APK: 문서 폴더에 저장하고 공유 창을 연다. 웹: 내려받기
async function exportFile(name, text) {
  if (!native) {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    return '';
  }
  const { uri } = await Filesystem.writeFile({ path: name, data: text, directory: Directory.Cache, encoding: Encoding.UTF8 });
  // 안드로이드 10 이하는 저장 권한이 없어 실패할 수 있다. 그때는 공유로만 내보낸다
  const saved = await Filesystem.writeFile({ path: 'lgs-calc-backup/' + name, data: text, directory: Directory.Documents, encoding: Encoding.UTF8, recursive: true }).then(() => true, () => false);
  let shared = true;
  try { await Share.share({ title: name, files: [uri], dialogTitle: '백업 파일 보내기' }); } catch (e) { shared = false; if (!saved && !/cancel/i.test(e.message || '')) throw e; }
  if (saved) return '문서/lgs-calc-backup 폴더에 저장했습니다: ' + name;
  return shared ? '백업 파일을 공유했습니다.' : '공유를 취소해 백업 파일이 저장되지 않았습니다.';
}

// 화면은 세로 고정. 산출표 전체 화면에서만 회전을 허용한다 ('free' | 'landscape' | 'portrait')
const orient = m => native ? (m === 'free' ? ScreenOrientation.unlock() : ScreenOrientation.lock({ orientation: m })).catch(() => {}) : Promise.resolve();

// 카메라 촬영 또는 갤러리 선택(앱 전용). 취소하면 null
async function photo(src) {
  try {
    const r = src === 'camera' ? await Camera.takePhoto({ quality: 92, saveToGallery: false }) : (await Camera.chooseFromGallery({ quality: 92, limit: 1 })).results[0];
    if (!r) return null;
    const url = r.webPath || (r.uri && Capacitor.convertFileSrc(r.uri));
    return await (await fetch(url)).blob();
  } catch (e) {
    if (/cancel|no image|not select/i.test(e.message || '')) return null;
    throw e;
  }
}

const LGS = { native, photo: native ? photo : null, fb: null, onBack: null, orient, exportFile, copy: text => Clipboard.write({ string: text }) };

if (native) {
  let last = 0;
  App.addListener('backButton', () => {
    if (LGS.onBack && LGS.onBack()) return;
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
  // 천장(c…, q…)과 자유형·다각형(x…, y…)은 별도 컬렉션. 이전 버전 앱은 모르는 문서를 지우거나 되돌려 쓴다
  const ref = (uid, k) => doc(db, 'users', uid, /^[xy]/.test(k) ? 'poly' : /^[cq]/.test(k) ? 'ceil' : 'v2', k);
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
    legacy: async uid => Object.fromEntries((await getDocs(collection(db, 'users', uid, 'data'))).docs.map(d => [d.id, d.data()])),
    // 세 컬렉션을 합쳐서 알린다. 모두 한 번씩 받은 뒤에 시작한다
    watch(uid, cb, err) {
      const got = {};
      const stop = ['v2', 'ceil', 'poly'].map(col => onSnapshot(collection(db, 'users', uid, col), s => {
        got[col] = { docs: Object.fromEntries(s.docs.map(d => [d.id, d.data()])), cache: s.metadata.fromCache };
        const all = [got.v2, got.ceil, got.poly];
        if (all.every(Boolean)) cb(Object.assign({}, ...all.map(x => x.docs)), all.some(x => x.cache));
      }, err));
      return () => stop.forEach(f => f());
    },
  };
}
window.LGS = LGS;
