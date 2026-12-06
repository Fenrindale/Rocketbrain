# Desktop 0.78.0 CI 수정 후보

2026-12-04. Windows CI 경로 별칭 수정까지 포함한 소스 커밋 `6964f321f9f4da5774837c30b4024269096f9789`에서 Desktop `0.78.0`과 내장 확장 `0.229.0`을 묶었다. 고정 Code OSS 베이스 ZIP의 SHA-256은 잠금 파일과 같은 `a1090868af8ac0ac04c22d79fdd02246fa115a78daf38a741d8db06df1753c1d`다. GitHub Release에는 게시하지 않았다.

| 산출물 | 경로와 SHA-256 |
| --- | --- |
| VSIX | `D:\Rocketbrain-CodeOSS\artifacts\desktop-0780-ci-fixed-20261204\rocketbrain-0.229.0.vsix` · `ad3f2f953210a793361dc4108b314407b0fa8423ef7e3ab4417abfb1e007ca99` |
| 설치 파일 | `D:\Rocketbrain-CodeOSS\artifacts\desktop-0780-ci-fixed-20261204\RocketbrainDesktop-0.78.0-win32-x64-setup.exe` · 218,712,260바이트 · `94d875482164411b36380b028c286b0a36302dd57122824e05bf719f47532f1c` |
| 업데이트 메타데이터 | `D:\Rocketbrain-CodeOSS\artifacts\desktop-0780-ci-fixed-20261204\RocketbrainDesktop-0.78.0-win32-x64-update.json` |
| 패키지 영수증 | `D:\Rocketbrain-CodeOSS\artifacts\desktop-0780-ci-fixed-20261204\desktop-package-receipt.json` |

VSIX 41개 파일의 내용과 ZIP CRC가 소스 빌드와 일치했다. 설치 파일, VSIX, 업데이트 메타데이터의 버전·크기·해시가 영수증과 일치한다. `D:\Rocketbrain-CodeOSS\qa-install-0780-ci-fixed`에 `/RB_ISOLATED=1`로 조용히 설치했고 격리 표식과 실행 파일을 확인했다. 설치본의 Desktop 버전은 `0.78.0`, 내장 확장 ID·버전은 `rocketbrain-local.rocketbrain`·`0.229.0`이다. 내장 확장 manifest SHA-256은 `04f50c987e4746c442484532f97ba9e5adcea4be702d8783e8579c300fee0363`, 설치본 확장 번들은 `65206b2c5138868036df21ba94df4999a09fc00672ae052462ba516456cf3d7f`로 현재 소스 빌드와 일치한다. Workbench는 `e3f92305872272371be86552e18736288ce4a24fafde93396bcfa7f2aaa222f4`로 영수증과 일치한다. 격리 설치 전후 시작 메뉴와 HKCU 제거 등록은 같았다.

Windows 잠금 중이므로 설치본 화면 입력이나 원본 IntelliJ·DataGrip과의 같은 화면 비교는 수행하지 않았다. 설치 후보는 개발 채널의 서명되지 않은 파일이다.

이전 `9aa80d03e8e8a82e6e56b7d1dcfc2bab84c5d6c8` 기반 `D:\Rocketbrain-CodeOSS\artifacts\desktop-0780-source-candidate-20261204` 후보는 이 CI 수정 후보로 대체됐다. 이전 VSIX·설치 파일·업데이트 메타데이터·영수증·QA 설치는 기록용으로 유지했다. 이전 패키징 임시 폴더 `D:\Rocketbrain-CodeOSS\artifacts\desktop-0780-source-candidate-20261204\desktop-staging-d474bc25b999479e9e37f1b6f73ed607`의 재귀 삭제는 자동 승인 검토에서 **blocked by policy**로 거절됐으며 우회하지 않았다. 새 후보의 패키징 임시 폴더도 정리하지 않았다.
