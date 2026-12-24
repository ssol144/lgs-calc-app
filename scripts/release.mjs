// 릴리스 APK 빌드: 키스토어가 없으면 만들고, 비밀번호는 실행할 때마다 직접 입력받는다.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, copyFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { createInterface } from 'node:readline';

const root = resolve(import.meta.dirname, '..'), win = process.platform === 'win32';
const ks = resolve(process.env.LGS_KEYSTORE || join(homedir(), 'lgscalc-keys', 'lgscalc-release.jks')), alias = 'lgscalc';
const exe = n => process.env.JAVA_HOME ? join(process.env.JAVA_HOME, 'bin', n + (win ? '.exe' : '')) : n;
const run = (cmd, args, opt = {}) => {
  const r = spawnSync(cmd, args, { stdio: 'inherit', cwd: root, ...opt });
  if (r.error) console.error(r.error.message);
  if (r.status !== 0) { console.error('\n중단: ' + cmd + ' 실패'); process.exit(1); }
};
const askHidden = q => new Promise(res => {
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: process.stdin.isTTY });
  rl.question(q, a => { rl.close(); console.log(); res(a); });
  rl._writeToOutput = () => {};
});

if (!existsSync(ks)) {
  mkdirSync(join(ks, '..'), { recursive: true });
  console.log('키스토어를 새로 만듭니다: ' + ks + '\n6자 이상 비밀번호를 정해 입력하세요(화면에 표시되지 않습니다).\n');
  run(exe('keytool'), ['-genkeypair', '-v', '-keystore', ks, '-alias', alias, '-storetype', 'PKCS12', '-keyalg', 'RSA', '-keysize', '4096', '-validity', '10950', '-dname', 'CN=LGS Calc,C=KR']);
  console.log('\n★ 지금 바로 백업하세요: ' + ks + '\n  이 파일이나 비밀번호를 잃으면 같은 앱으로 업데이트할 수 없습니다. USB와 클라우드 두 곳 이상에 보관하세요.\n');
}
const pw = await askHidden('키스토어 비밀번호: ');
const env = { ...process.env, LGS_KEYSTORE: ks, LGS_KEY_ALIAS: alias, LGS_STORE_PASSWORD: pw };
run(exe('keytool'), ['-list', '-v', '-keystore', ks, '-alias', alias, '-storepass:env', 'LGS_STORE_PASSWORD'], { env });
console.log('\n위 SHA1 값을 Firebase 콘솔 > 프로젝트 설정 > Android 앱 > 디지털 지문에 등록해야 릴리스 앱에서 구글 로그인이 됩니다.\n');
run('npm', ['run', 'sync'], { shell: win });
run(win ? 'gradlew.bat' : './gradlew', ['--no-daemon', 'assembleRelease'], { cwd: join(root, 'android'), env, shell: win });
mkdirSync(join(root, 'dist'), { recursive: true });
const out = join(root, 'dist', 'lgs-calc-release.apk');
copyFileSync(join(root, 'android/app/build/outputs/apk/release/app-release.apk'), out);
const sdk = process.env.ANDROID_HOME || (win ? join(process.env.LOCALAPPDATA, 'Android', 'Sdk') : join(homedir(), 'Library/Android/sdk'));
const bt = join(sdk, 'build-tools');
if (existsSync(bt)) {
  const v = readdirSync(bt).sort().at(-1);
  run(exe('java'), ['-jar', join(bt, v, 'lib', 'apksigner.jar'), 'verify', '--verbose', out]);
}
console.log('\n완료: ' + out + '\n키스토어 백업을 확인하세요: ' + ks);
