# 경량벽체 물량계산 — 설치·Firebase·빌드·배포 가이드

## 1. 내 PC 준비 (Windows 기준)

`check-env.bat`을 더블클릭하면 설치 여부가 나옵니다.

| 항목 | 필요 버전 | 없을 때 |
|---|---|---|
| Node.js | **24 이상** (Capacitor 9 요구) | https://nodejs.org 에서 LTS 설치 |
| JDK | **21** (17은 Capacitor 9에서 빌드 불가) | Android Studio에 들어 있는 JDK를 쓰면 됨 |
| Android Studio + SDK 37 | 최신 안정판 | https://developer.android.com/studio 설치 후 첫 실행에서 Standard 선택 |

Android Studio의 JDK를 쓰도록 PowerShell에서 한 번 설정하고 창을 다시 엽니다. 설치된 JDK가 21보다 높아 빌드가 실패하면 JDK 21을 https://adoptium.net 에서 따로 설치해 그 경로로 바꾸세요.

```powershell
setx JAVA_HOME "C:\Program Files\Android\Android Studio\jbr"
```

```powershell
setx ANDROID_HOME "$env:LOCALAPPDATA\Android\Sdk"
```

프로젝트 폴더에서 한 번 실행합니다.

```powershell
npm install
```

## 2. Firebase 프로젝트 만들기

콘솔 메뉴 이름은 바뀔 수 있습니다. 위치가 다르면 같은 이름을 콘솔 검색창에서 찾으세요.

1. https://console.firebase.google.com → **프로젝트 만들기** → 이름 입력(예: lgs-calc). 애널리틱스는 꺼도 됩니다.
2. **Authentication** → 시작하기 → 로그인 방법 → **Google** 사용 설정 → 지원 이메일 선택 → 저장.
3. **Firestore Database** → 데이터베이스 만들기 → 위치 **asia-northeast3(서울)** → **프로덕션 모드**. 위치는 나중에 바꿀 수 없습니다.
4. 프로젝트 설정(톱니바퀴) → 일반 → 내 앱 → **웹(`</>`)** 추가 → 표시되는 `firebaseConfig` 값을 `www/firebase-config.js`에 붙여 넣습니다. 파일 안의 예시 형식을 따르세요.
5. 같은 화면에서 **Android** 앱 추가
   - 패키지명: `com.seonyoung.lgscalc`
   - SHA-1(디버그): `F4:B1:ED:B1:AF:CB:CD:1E:D4:4E:AF:3B:E5:4C:C9:2E:F0:E0:56:1D`
   - 위 값은 따로 받은 프로젝트 zip의 `android/app/debug.keystore` 기준입니다. 이 파일은 공개 저장소에 없으니, 저장소에서 받았다면 zip에서 복사해 넣으세요.
   - 릴리스 SHA-1은 4번 단계에서 나온 값을 **디지털 지문 추가**로 더 등록합니다. 빠지면 릴리스 앱에서만 로그인이 실패합니다.
6. SHA-1을 등록한 **뒤에** `google-services.json`을 내려받아 `android/app/google-services.json`에 넣습니다. 지문을 추가할 때마다 다시 받으세요.

`firebaseConfig`와 `google-services.json`은 비밀번호가 아닙니다. 데이터 보호는 `firestore.rules`가 맡고, 본인 계정 데이터만 읽고 쓰게 되어 있습니다.

### 저장 구조 (v1.2부터)

| 경로 | 내용 |
|---|---|
| `users/{uid}/v2/p{현장id}` | 현장명, 메모, 생성일, 산출 기준, 단가 |
| `users/{uid}/v2/u{현장id}` | 최종 수정일 |
| `users/{uid}/v2/w{벽체id}` | 벽체 1개 = 문서 1개 (소속 현장 id 포함) |
| `users/{uid}/ceil/c{천장id}` | 천장 1개 = 문서 1개 (v1.5부터) |
| `users/{uid}/ceil/q{현장id}` | 천장 산출 기준. 기본값과 다를 때만 만듦 |
| `users/{uid}/poly/x{벽체id}` | 자유형 벽체 (v1.6부터) |
| `users/{uid}/poly/y{천장id}` | 다각형 천장 (v1.6부터) |

천장을 `v2`가 아닌 `ceil`에 두는 이유: v1.4 이하 앱은 `v2`에서 모르는 문서를 지웁니다. 보안 규칙은 v1.4와 같습니다. v1.4 이하 앱에서는 천장이 보이지 않으니 모든 기기를 v1.5로 올리세요. 자유형·다각형도 같은 이유로 `poly`에 따로 둡니다. v1.5 이하 앱에서는 보이지 않으니 모든 기기를 v1.6으로 올리세요. 보안 규칙은 바뀌지 않았습니다. 백업 파일 버전은 3이고, 버전 1·2 파일도 그대로 가져옵니다. 버전 3 파일은 v1.5 이하 앱에서 열 수 없습니다.

v1.1의 `users/{uid}/data/`는 처음 연결할 때 "기존 데이터" 현장으로 한 번 옮기고, 원본은 지우지 않습니다. v1.1과 v1.2는 서로 동기화되지 않으니 모든 기기를 v1.2로 올리세요. **보안 규칙도 바뀌었으니 `firestore.rules`를 다시 게시해야 합니다.** `npm run deploy`를 실행하면 함께 게시됩니다.

### 동기화 규칙

- 오프라인에서 고친 내용은 앱을 껐다 켜도 남아 있다가 연결되면 올라갑니다.
- 같은 벽체를 두 기기에서 동시에 고치면 나중에 저장된 쪽이 남습니다.
- 처음 로그인하면 기기에 있던 벽체는 서버 목록에 합쳐지고, 단가·산출 기준은 서버 값이 있으면 서버 값을 따릅니다.

- **수정 이력은 동기화되지 않습니다.** 기기마다 따로 쌓이며, 옮기려면 백업 파일을 쓰세요.
- 한 기기에서 현장을 삭제하면 로그인한 다른 기기에서도 현장과 이력이 삭제됩니다.

### 백업

현장 목록 → **전체 백업 내보내기**. APK는 `문서/lgs-calc-backup` 폴더에 저장하고 공유 창을 엽니다. 안드로이드 10 이하에서는 폴더 저장이 안 될 수 있으니 공유로 보내 두세요. 파일 형식의 버전은 `www/index.html`의 `BK_VER`이며, 구조를 바꿀 때는 버전을 올리고 `BK_UP`에 변환 함수를 추가합니다.

### 천장 (v1.5부터)

- 계산: `www/index.html`의 `calcCeil`(수량), `costCeil`(금액). 벽체의 `calc`, `cost`와 분리되어 있습니다.
- 간격·정척·할증·피스 기본값은 회사 기준을 확인하기 전의 가정값입니다. 단가 탭 → 산출 기준 → 천장에서 바꿉니다.
- 산출식은 산출표 탭 아래 "천장 산출 방식"에 있습니다.

### 자유형 벽체 · 다각형 천장 (v1.6부터)
- 벽체 형태 "자유형", 천장 형태 "다각형"에서 변마다 길이(m)와 방향을 넣습니다. 각도는 → 0°, ↑ 90°, 반시계 방향입니다.
- 방향이 같은 구간은 하나로 합치고, 방향이 바뀌는 곳을 코너로 셉니다.
- 다각형 천장틀은 외곽 상자 끝에서부터 간격마다 줄을 긋고 안쪽 구간만 더합니다. 꺾인 벽을 따라 추가로 넣는 캐링·달대는 세지 않습니다.

### 도면에서 따기 (v1.6부터)
1. 벽체나 천장 탭에서 "도면에서 따기" → 카메라, 갤러리, 파일(PDF·JPG·PNG) 중 선택
2. 치수를 아는 두 점을 찍고 실제 길이(mm) 입력. 긴 치수일수록 정확합니다.
3. 꼭짓점을 차례로 누름. 누르고 있으면 돋보기로 조준하고, 밀면 이동합니다. 시작점을 누르면 닫힙니다.
4. 도면 치수대로 변 길이를 고친 뒤 목록에 넣기
- 도면 이미지(긴 변 2000px)와 딴 구획은 그 기기의 IndexedDB에 저장되고 백업 파일에 들어갑니다. **동기화되지는 않습니다.** 다른 기기에는 목록에 넣은 벽체·천장만 보입니다.
- 비스듬히 찍은 사진의 원근은 보정하지 않습니다.

### DXF 가져오기 (v1.6부터)
- 읽는 것: LWPOLYLINE, POLYLINE, LINE(끝점이 만나면 이어 붙임). 호가 있는 폴리라인은 15° 이하의 짧은 직선으로 나눕니다.
- 읽지 않는 것: 블록(INSERT) 안의 선, ARC·CIRCLE·SPLINE, 글자, 해치, DWG, Binary DXF
- 벽을 두 줄로 그린 도면은 길이가 약 2배로 잡힙니다. 중심선 레이어를 쓰세요.

### 도면 스캔 (시험 기능)

벽체 탭 → **도면 스캔으로 넣기**. 형광펜으로 칠한 벽을 색으로 찾아 길이를 재고 벽체로 등록합니다.

- 판독: `www/scan-core.js` (인터넷과 AI를 쓰지 않음). 화면: `www/index.html`의 "도면 스캔" 부분
- PDF 읽기: pdf.js. `npm run build`가 `www/pdf/`로 복사합니다.
- 작업 중인 도면은 현장마다 1개, 이 기기의 IndexedDB `kv`에 `scan:` 키로 저장합니다. 동기화와 백업에는 들어가지 않습니다.
- **가상 도면으로만 시험했습니다.** 실제 스캔본으로 확인하기 전에는 길이를 도면 치수와 대조하세요.

## 3. 웹 배포 (Firebase Hosting)

```powershell
npx firebase login
```

```powershell
npx firebase use --add
```

```powershell
npm run deploy
```

끝나면 `https://프로젝트ID.web.app` 주소가 나옵니다. 보안 규칙도 함께 배포됩니다. **규칙이 배포되기 전에는 동기화가 되지 않습니다.**

## 4. APK 빌드

디버그:

```powershell
npm run sync
```

```powershell
cd android; .\gradlew.bat assembleDebug; cd ..
```

결과: `android/app/build/outputs/apk/debug/app-debug.apk`

릴리스(서명 포함):

```powershell
npm run release
```

1. 처음 실행하면 키스토어를 만들면서 비밀번호를 두 번 묻습니다. 직접 정해 입력하세요.
2. 이어서 `키스토어 비밀번호:`에 같은 비밀번호를 입력하면 빌드됩니다. 비밀번호는 파일에 저장되지 않습니다.
3. 결과는 `dist/lgs-calc-release.apk`, 화면에 나온 SHA1은 2-5에 등록합니다. 처음이라면 등록 → `google-services.json` 다시 받기 → `npm run release`를 한 번 더 실행합니다.

> **키스토어 백업 필수**: `C:\Users\사용자\lgscalc-keys\lgscalc-release.jks`
> 이 파일이나 비밀번호를 잃으면 기존 앱에 업데이트를 설치할 수 없고, 삭제 후 재설치해야 합니다. USB와 클라우드 등 두 곳 이상에 보관하고, 비밀번호는 파일과 따로 적어 두세요.

새 버전을 낼 때는 `android/app/build.gradle`의 `versionCode`를 1씩 올립니다.

## 5. 폰에 설치

**APK 파일로 설치**: 링크나 카카오톡·구글 드라이브로 폰에 받기 → 파일 열기 → "출처를 알 수 없는 앱 설치"를 해당 앱에 허용 → 설치. 삼성 폰에서 막히면 설정 → 보안 및 개인정보 보호 → **보안 위험 자동 차단**을 잠시 끄고 설치 후 다시 켜세요.

**USB + adb**: 설정 → 휴대전화 정보 → 소프트웨어 정보 → 빌드번호 7번 탭 → 개발자 옵션 → USB 디버깅 켜기 → USB 연결 후

```powershell
& "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" install -r dist\lgs-calc-release.apk
```

디버그 APK와 릴리스 APK는 서명이 달라 서로 덮어쓸 수 없습니다. 바꿀 때는 기존 앱을 삭제해야 하고, **삭제하면 그 폰에만 저장된 데이터도 지워집니다.** 먼저 로그인해 동기화하거나 "엑셀용 복사"로 백업하세요.

## 코드 수정 위치

| 파일 | 역할 |
|---|---|
| `www/index.html` | 화면, 계산, 동기화 로직 |
| `src/bridge.js` | 복사·뒤로가기·Firebase 연결. 고친 뒤 `npm run build` |
| `www/firebase-config.js` | 웹 Firebase 설정값 |

## 다운로드 링크의 APK 교체

새 릴리스 APK를 `download/lgs-calc.apk`로 덮어쓰고 커밋·푸시하면 같은 링크로 새 버전이 받아집니다. 디버그 서명에서 릴리스 서명으로 처음 바꿀 때는 기존 앱을 삭제하고 설치해야 합니다.
