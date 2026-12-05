# Desktop 0.86.0 격리 설치 후보

2026-12-05. 고정 Code OSS/VSCodium 기반에 확장 0.237.0을 포함해 Desktop 0.86.0을 포장했다. VSIX 41개 파일의 내용과 ZIP CRC를 확인했고, 설치 파일의 해시와 포장 영수증을 대조했다.

| 산출물 | 경로 | SHA-256 |
| --- | --- | --- |
| VSIX | `D:\Rocketbrain-CodeOSS\artifacts\desktop-0860-source-20261205\rocketbrain-0.237.0.vsix` | `73d9fc2b0a965f344e684a580f2d6dcfb7ede71b0e0d2473203d7d2ecf6ba6af` |
| Windows 설치 파일 | `D:\Rocketbrain-CodeOSS\artifacts\desktop-0860-source-20261205\RocketbrainDesktop-0.86.0-win32-x64-setup.exe` | `2d57f0686c32a340b51302e8dd700438a66aa8c662763f66d15f09e327a7728b` |

설치 파일은 **218,744,063바이트**다. `D:\Rocketbrain-CodeOSS\qa-install-0860-source`에 격리 설치했으며 표식과 제품명을 확인했다. 설치된 Workbench 해시 `7d8504bb6a9ce38ce5728a9100055b9217a02168989ddd584a2053bc0d97e282`와 확장 manifest 해시 `68e90ab10c52216e6ad60cfa361bc41b2dcaacae969c475ea0ee8dc4df04255d`는 영수증과 일치한다. 설치된 확장 bundle 해시 `a1357991ef0bfc53ddc5a866c56c38bdb193fb0375454c40917228a817578839`는 현재 빌드와 같다. 격리 설치 스크립트는 등록된 기존 설치본 통합이 전후 동일한지도 확인했다.

이 검사는 파일 배치와 무결성에 한정된다. 사용자 잠금 해제 알림 전 원본 IntelliJ·DataGrip 또는 Rocketbrain 설치본에 새 입력을 넣지 않았다. 선택 화면 **0/322**, 공급자 연결 **0/357**, 선택 키맵 **0/400**의 동일 조건 관문은 그대로다.
