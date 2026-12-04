# Desktop 0.84.0 격리 설치 후보

이 후보는 공개 Windows CI에서 부분 Gradle 가져오기 시험 두 건이 실패해 0.85.0 후보로 대체했다. 0.84 설치 파일은 회귀 수정 전 소스이므로 수락 대상으로 사용하지 않는다.

2026-12-05. 고정 Code OSS/VSCodium 기반에 확장 0.235.0을 내장해 Desktop 0.84.0을 포장하고 격리 설치했다. VSIX 41개 파일의 내용과 ZIP CRC, 설치 파일과 포장 영수증의 해시를 대조했다. 새 포장 단계의 임시 디렉터리는 작업 후 제거됐으며 기존 등록 설치본 0.59.0은 바뀌지 않았다.

| 산출물 | 경로 | SHA-256 |
| --- | --- | --- |
| VSIX | `D:\Rocketbrain-CodeOSS\artifacts\desktop-0840-source-20261205\rocketbrain-0.235.0.vsix` | `068be5a2735be9437c235f448790f19fcd368a4d74a04f50bc8c81b68e73ad26` |
| Windows 설치 파일 | `D:\Rocketbrain-CodeOSS\artifacts\desktop-0840-source-20261205\RocketbrainDesktop-0.84.0-win32-x64-setup.exe` | `9e1c39099c719d5cdddc2f65c5c81383466369877a446249d7cc4202fd6b315f` |

설치 파일은 **218,723,674바이트**다. `D:\Rocketbrain-CodeOSS\qa-install-0840-source`의 격리 표식, 제품 0.84.0, 내장 확장 0.235.0을 확인했다. 설치된 Workbench 해시 `de3436473d8961f20c7d5b6f5e60cba714c389c509800a428709d32e301a66e0`와 확장 manifest 해시 `d95fdd54dddc2fe6167596c92a6a75aa8ca162177989d6f9d846180210e2b005`는 포장 영수증과 같다. 설치된 확장 bundle 해시 `5211070190a1096cb6f86da080ff58c30a815abb94dc9823d1f88785d3dbee9b`는 현재 빌드와 같다.

이 결과는 파일과 격리 설치의 무결성만 확인한다. 원본 IntelliJ·DataGrip과 설치본의 같은 입력·화면·결과는 Windows 잠금 해제 알림 전이므로 시험하지 않았다. 선택 화면 **0/322**, 공급자 **0/357**, 키맵 **0/400**의 수락 상태를 유지한다.
