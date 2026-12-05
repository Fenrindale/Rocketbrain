# Desktop 0.85.0 격리 설치 후보

2026-12-05. 공개 Windows CI에서 확인된 0.84 부분 Gradle 가져오기 회귀를 수정하고, 고정 Code OSS/VSCodium 기반에 확장 0.236.0을 포함해 Desktop 0.85.0을 포장했다. VSIX 41개 파일의 내용·ZIP CRC, 설치 파일과 포장 영수증의 해시를 확인했다. 포장용 임시 디렉터리는 작업 후 제거됐고 기존 등록 설치본 0.59.0은 바뀌지 않았다.

| 산출물 | 경로 | SHA-256 |
| --- | --- | --- |
| VSIX | `D:\Rocketbrain-CodeOSS\artifacts\desktop-0850-source-20261205\rocketbrain-0.236.0.vsix` | `be214e48ef5bd69eb628f59616a9aea6cdd5147e7fcf97300a49b821ccb8f94f` |
| Windows 설치 파일 | `D:\Rocketbrain-CodeOSS\artifacts\desktop-0850-source-20261205\RocketbrainDesktop-0.85.0-win32-x64-setup.exe` | `f7b1e513cab31243b7fb72051416775be68f74025c98c519a56e7827b3d13332` |

설치 파일은 **218,723,591바이트**다. `D:\Rocketbrain-CodeOSS\qa-install-0850-source`에서 격리 표식, 제품 0.85.0, 확장 0.236.0을 확인했다. 설치된 Workbench 해시 `de3436473d8961f20c7d5b6f5e60cba714c389c509800a428709d32e301a66e0`와 확장 manifest 해시 `08c5eaa9216ed374be86801676945ab9366d5b83de0327ade9c733769fbae9ff`는 영수증과 같다. 설치된 확장 bundle 해시 `55ad2577c3d86d4c2b7e152ea7c91573087d2092387cb3caba95a3ec2d85c632`는 현재 빌드와 같다.

이 검사는 설치 파일과 파일 배치의 무결성을 확인한다. 원본 IntelliJ·DataGrip과 설치본에 같은 마우스·키 입력을 넣어 화면·팝업·결과를 대조하지 않았다. 선택 화면 **0/322**, 공급자 **0/357**, 키맵 **0/400**을 유지한다. [다음 입력 계획](ui-paired-next-input-plan-085.md)은 사용자 잠금 해제 알림 뒤 실행한다.
