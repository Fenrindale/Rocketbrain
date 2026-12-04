# Desktop 0.97.0 격리 설치 후보

2026-12-05. 고정 Code OSS 1.143.1/VSCodium 1.143.17232 기반에 Rocketbrain 확장 0.248.0을 포함했다. VSIX 41개 파일의 내용과 ZIP CRC를 확인했다.

| 산출물 | 경로 | SHA-256 |
| --- | --- | --- |
| VSIX | `D:\Rocketbrain-CodeOSS\artifacts\desktop-0970-source-20261205\rocketbrain-0.248.0.vsix` | `c3d750e9058390b1f6a5689e4015c7f2346fec7bf9258ee36b6846deb76ee3b2` |
| Windows 설치 파일 | `D:\Rocketbrain-CodeOSS\artifacts\desktop-0970-source-20261205\RocketbrainDesktop-0.97.0-win32-x64-setup.exe` | `33f418b9793bca10f65115501e09af9cff930e44cb43ab053c2c7d8b0ed57968` |

설치 파일은 **218,786,875바이트**다. `D:\Rocketbrain-CodeOSS\qa-install-0970-source`에 격리 설치했다. 격리 마커와 실행 파일이 있으며 제품 이름은 Rocketbrain이다. 설치된 Workbench SHA-256 `15726821595c4d37f8f9c5915981c4217a5bb95e1938fbad83d73dc2fe0fe778`와 내장 확장 manifest는 포장 영수증과 일치한다. 설치된 확장 bundle도 현재 소스 빌드와 일치한다. 격리 설치 절차는 등록 설치의 바로가기·제거 정보를 설치 전후 비교해 변화가 없음을 확인했다.

파일 무결성은 버튼·메뉴·키·마우스 동작의 증거가 아니다. 잠금 해제 알림 전 원본과 설치본에 새 입력을 보내지 않았다. 동일 조건 수락은 화면 **0/322**, 공급자 연결 **0/357**, 선택 키맵 **0/400**이다. 이 후보가 포함된 공개 커밋 `0ad493aa`의 GitHub Actions 8개는 모두 통과했다.
