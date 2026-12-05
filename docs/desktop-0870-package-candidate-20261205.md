# Desktop 0.87.0 격리 설치 후보

2026-12-05. 고정 Code OSS/VSCodium 기반에 확장 0.238.0을 포함해 Desktop 0.87.0을 포장했다. VSIX 41개 파일의 내용과 ZIP CRC를 검사하고, 설치 파일의 해시를 포장 영수증과 대조했다.

| 산출물 | 경로 | SHA-256 |
| --- | --- | --- |
| VSIX | `D:\Rocketbrain-CodeOSS\artifacts\desktop-0870-source-20261205\rocketbrain-0.238.0.vsix` | `551f5d36f788addbcad7b6846bd0b7d8a14c6fdb9776aae6801169995a3023b2` |
| Windows 설치 파일 | `D:\Rocketbrain-CodeOSS\artifacts\desktop-0870-source-20261205\RocketbrainDesktop-0.87.0-win32-x64-setup.exe` | `9444951504fb1a1a972f27e5f2300f792c3c69a76767b5fa2fccade3233fbce4` |

설치 파일은 **218,748,356바이트**다. `D:\Rocketbrain-CodeOSS\qa-install-0870-source`에 격리 설치하고 표식과 제품명을 확인했다. 설치된 Workbench 해시 `2b26061443e596fddccbcff38d687b580b562974c1a9d772b2dde6a42fe28b76`와 확장 manifest 해시 `902d666d93fb5a090672238c3bd2a6d3214ad7b5283e6dcafbcc85ab22f90e5d`는 영수증과 같다. 설치된 확장 bundle 해시 `cd03555366cda8b80bbfd563a5b8f4596c597c7eeb4169d48e913e73a69f70d4`는 현재 소스 빌드와 같다. 격리 설치 스크립트는 기존 등록 설치본 통합이 전후 동일한지도 확인했다.

파일 무결성 검사는 실제 클릭·키 입력 결과를 입증하지 않는다. 잠금 해제 알림 전 원본 IntelliJ·DataGrip 또는 Rocketbrain 설치본에 새 입력을 보내지 않았다. 선택 화면 **0/322**, 공급자 연결 **0/357**, 선택 키맵 **0/400**의 동일 조건 수락은 그대로다.
