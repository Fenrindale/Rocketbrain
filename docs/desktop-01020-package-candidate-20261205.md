# Desktop 0.102.0 격리 설치 후보

2026-12-05. 고정 Code OSS 1.143.1/VSCodium 1.143.17232 기반에 Rocketbrain 확장 0.253.0을 포함했다. CockroachDB 동시 연결 수정까지 포함한 새 패키지다. VSIX 41개 파일의 내용과 ZIP CRC를 확인했다.

| 산출물 | 경로 | SHA-256 |
| --- | --- | --- |
| VSIX | `D:\Rocketbrain-CodeOSS\artifacts\desktop-01020-fixed-20261205\rocketbrain-0.253.0.vsix` | `3605b76dfb40623654698bf5eede7ccaf1bdccab811f69d5775b625750f684b9` |
| Windows 설치 파일 | `D:\Rocketbrain-CodeOSS\artifacts\desktop-01020-fixed-20261205\RocketbrainDesktop-0.102.0-win32-x64-setup.exe` | `4a2ea1c6640898476bf3f8c04feae1d0298cebc8fd92bbaf906b59d81334f7a1` |

설치 파일은 **218,821,541바이트**다. `D:\Rocketbrain-CodeOSS\qa-install-01020-fixed`에 격리 설치했다. 패키지 영수증과 설치본의 Workbench SHA-256은 `ad82f211ed2b0d1a8ff926ffd6afc6f6f2e84ed5055e1d642307067539c47149`, 확장 manifest SHA-256은 `0beae20e7bdb6a8b68274ebbf599605395f532fb4104e4c43a3f0e1e3deb03b1`, 확장 bundle SHA-256은 `3de140a9db37f8d4413e4b23c3da55f55d0b3044d25c20aa17bbaec5748d09b6`로 일치했다. 업데이트 메타데이터의 설치 파일 해시도 일치했다. 격리 설치 마커가 있고 Windows 등록 설치본과 바로가기는 0.59.0 상태로 유지됐다.

이 무결성 검사는 원본과 설치본의 버튼·메뉴·키·마우스 동작을 검증하지 않는다. 잠금 해제 알림 전 두 앱에 새 입력을 보내지 않았다. 동일 조건 수락은 화면 **0/322**, 공급자 연결 **0/357**, 선택 키맵 **0/400**이다. 공개 Release에는 업로드하지 않았다.
