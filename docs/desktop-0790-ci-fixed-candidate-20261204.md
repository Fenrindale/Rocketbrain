# Desktop 0.79.0 CI 수정 후보

2026-12-04. Gradle 가져오기 회귀 수정 커밋 `0b8b97034bf3c8a2c2f59f7a73136dfbe22f3c28`에서 Desktop `0.79.0`과 내장 확장 `0.230.0`을 다시 묶었다. 같은 버전의 [앞선 설치 후보](desktop-0790-package-candidate-20261204.md)는 보존했다. 고정 Code OSS 기반 ZIP SHA-256은 잠금 파일과 같은 `a1090868af8ac0ac04c22d79fdd02246fa115a78daf38a741d8db06df1753c1d`다. 공개 GitHub Release에는 게시하지 않았다.

| 산출물 | 로컬 경로·SHA-256 |
| --- | --- |
| VSIX | `D:\Rocketbrain-CodeOSS\artifacts\desktop-0790-ci-fixed-20261204\rocketbrain-0.230.0.vsix` · 5,349,933바이트 · `ce4956ff7f7e91a2bdb2dc08b3e74150fcdb7804b353a17a24e14eb59161be4e` |
| 설치 파일 | `D:\Rocketbrain-CodeOSS\artifacts\desktop-0790-ci-fixed-20261204\RocketbrainDesktop-0.79.0-win32-x64-setup.exe` · 218,715,646바이트 · `61f1a39194bc712d024395f5fd80d93f53a275f46837769f84a552d4be163d30` |
| 업데이트 메타데이터 | `D:\Rocketbrain-CodeOSS\artifacts\desktop-0790-ci-fixed-20261204\RocketbrainDesktop-0.79.0-win32-x64-update.json` · `1d8d2ab47bec1e5b2b7e28423ca1d80a8de9c8ea60d095ad766ed52268319394` |
| 패키지 영수증 | `D:\Rocketbrain-CodeOSS\artifacts\desktop-0790-ci-fixed-20261204\desktop-package-receipt.json` · `05a76a173553c28eee1823cc7897829d305c058ef4d3d5c0194489b06c1c97a5` |

`node scripts/package.js`가 새 VSIX 41개 파일의 내용과 ZIP CRC를 확인했다. `scripts/package-desktop.ps1`은 고정 기반 ZIP과 확장 버전을 검사해 설치 파일을 만들었다. 설치 파일 버전·크기·SHA-256은 영수증과 업데이트 메타데이터에 기록된 값과 일치한다.

`scripts/install-desktop-qa.ps1`로 기존 설치와 분리된 `D:\Rocketbrain-CodeOSS\qa-install-0790-ci-fixed`에 설치했다. 격리 표식과 실행 파일을 확인했고, 설치본의 제품 버전은 `0.79.0`, 내장 확장 ID·버전은 `rocketbrain-local.rocketbrain`·`0.230.0`이다. 내장 확장 manifest SHA-256 `ad2e58973f13d0c8cb7adbd01c49ea6be587e4f0346c7549296a86304046ee22`와 Workbench SHA-256 `e33f4cd6f3da0b81962a3f32684057958ef25e12cb8b0a3f53df28f470cb5950`은 영수증과 일치한다. 설치된 확장 번들 SHA-256 `54dafb843eadfabd6b0edfd55b29e630a9dca5c056a6b58bbfef8a1a33c16f0d`는 수정 소스 빌드와 일치한다. 격리 설치 전후 시작 메뉴·제거 등록은 설치 스크립트 검사에서 동일했다.

Windows 잠금 해제 통보가 아직 없어 `test-vsix.js`의 앱 호스트 실행과 Craft Anything CLI의 실제 화면·입력 검증은 수행하지 않았다. 원본 IntelliJ/DataGrip과 Rocketbrain 설치본의 동일 입력 결과를 이 해시 검사로 수락하지 않는다. 현재 화면 수락은 **0/322**, 공급자 연결 수락은 **0/357**이다.
