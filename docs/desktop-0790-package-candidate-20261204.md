# Desktop 0.79.0 격리 설치 후보

이 후보는 Gradle 가져오기 회귀 수정 후 다시 만든 [0.79.0 CI 수정 후보](desktop-0790-ci-fixed-candidate-20261204.md)로 대체됐다. 아래 기록은 이전 후보의 검증 범위다.

2026-12-04. 소스 코드 커밋 `e1b028036f6df8358e430a848facb6b8fffe0c91`에서 Desktop `0.79.0`과 내장 확장 `0.230.0`을 묶었다. 고정 Code OSS 기반 ZIP의 SHA-256은 잠금 파일과 같은 `a1090868af8ac0ac04c22d79fdd02246fa115a78daf38a741d8db06df1753c1d`다. 공개 GitHub Release에는 게시하지 않았다.

| 산출물 | 로컬 경로·SHA-256 |
| --- | --- |
| VSIX | `D:\Rocketbrain-CodeOSS\artifacts\desktop-0790-source-20261204\rocketbrain-0.230.0.vsix` · 5,349,899바이트 · `09d43caeac723a283347339d3abdd538bdeca6f6d3a5c83922be858123182826` |
| 설치 파일 | `D:\Rocketbrain-CodeOSS\artifacts\desktop-0790-source-20261204\RocketbrainDesktop-0.79.0-win32-x64-setup.exe` · 218,715,495바이트 · `82ba4b1ce00488f92e518b29a92531f9a189a183083d47d8cf2eaff9352fa55c` |
| 업데이트 메타데이터 | `D:\Rocketbrain-CodeOSS\artifacts\desktop-0790-source-20261204\RocketbrainDesktop-0.79.0-win32-x64-update.json` · `6c97d226a61f31b97f8697c26fe11d5e8cf737b48a6cc743917f76e6196853ca` |
| 패키지 영수증 | `D:\Rocketbrain-CodeOSS\artifacts\desktop-0790-source-20261204\desktop-package-receipt.json` · `cd936560952135548bdeb3266d08284856e55bf8b589c035192fa0ab570f6330` |

`node scripts/package.js`가 VSIX 41개 파일의 내용과 ZIP CRC를 확인했다. `scripts/package-desktop.ps1`은 고정 기반 ZIP과 확장 버전을 검사해 설치 파일을 만들었다. 설치 파일의 버전·크기·SHA-256은 영수증과 업데이트 메타데이터에 기록된 값과 일치한다.

`scripts/install-desktop-qa.ps1`로 기존 설치와 분리된 `D:\Rocketbrain-CodeOSS\qa-install-0790-source`에 설치했다. 격리 표식과 실행 파일을 확인했고, 설치본의 제품 버전은 `0.79.0`, 내장 확장 ID·버전은 `rocketbrain-local.rocketbrain`·`0.230.0`이다. 내장 확장 manifest SHA-256 `ad2e58973f13d0c8cb7adbd01c49ea6be587e4f0346c7549296a86304046ee22`와 Workbench SHA-256 `e33f4cd6f3da0b81962a3f32684057958ef25e12cb8b0a3f53df28f470cb5950`은 영수증과 일치한다. 설치된 확장 번들 SHA-256 `3e9c82aac400cfe7ff6574a7212bbcdeee40e96e3b4396b4672c7944cd1f38d4`는 소스 빌드와 일치한다. 격리 설치 전후 시작 메뉴·제거 등록은 설치 스크립트 검사에서 동일했다.

Windows 잠금 해제 통보가 아직 없어 `test-vsix.js`의 앱 호스트 실행과 Craft Anything CLI의 실제 화면·입력 검증은 수행하지 않았다. 원본 IntelliJ/DataGrip과 Rocketbrain 설치본의 동일 입력 결과를 이 해시 검사로 수락하지 않는다. 현재 화면 수락은 **0/322**, 공급자 연결 수락은 **0/357**이다.
