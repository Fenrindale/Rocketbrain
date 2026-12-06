# Desktop 0.116.0 격리 설치 후보

2026-12-05. 고정 Code OSS 1.143.1/VSCodium 1.143.17232 기반, 내장 확장 0.267.0. [소스 범위](desktop-01160-source-status-20261205.md)의 Navigation Bar 멤버 표시, Basic 공급자 사용자 JDBC 진입, Clone Safe Mode Java 가져오기 대기를 포함한다.

| 산출물 | 경로 | SHA-256 |
| --- | --- | --- |
| VSIX | D:\Rocketbrain-CodeOSS\artifacts\desktop-01160-source-20261205\rocketbrain-0.267.0.vsix | d87a281a4e98f4e58adda3747aee483319cd269e775757928d3be6a6c296a5cd |
| Windows 설치 파일 | D:\Rocketbrain-CodeOSS\artifacts\desktop-01160-source-20261205\RocketbrainDesktop-0.116.0-win32-x64-setup.exe | 1bf8eb5b171d9e5d8e477e9acb4924b68d2fd93159d309f54b2e3ce8d2914435 |

VSIX 41개 파일의 빌드 내용·ZIP CRC를 확인했다. 설치 파일은 218,878,261바이트다. `D:\Rocketbrain-CodeOSS\qa-install-01160-source`에 기존 등록 설치본과 분리해 설치했다. 설치된 Workbench SHA-256 `f49b1b9d7b3873c7eeea168a3584044cb2d81c2c8e32ee69fc2048771fc496cf`, 내장 확장 manifest `0f42dc346ee17091e9d6890cacdd1e238b7b9dbeea12f028cccbf7fb807aa861`, 확장 bundle `868e14517cdbecf510d9d3677abf1977e31b3e68610a263467454ca47c0462d8`을 확인했다. Workbench·manifest는 패키지 영수증과, bundle은 소스 빌드 출력과 일치한다. 업데이트 메타데이터의 설치 파일 이름·크기·해시도 영수증과 일치했다. 격리 설치 스크립트는 등록된 0.59.0 바로가기·제거 등록이 바뀌지 않았음을 확인했다.

원본 IntelliJ·DataGrip과 Rocketbrain 설치본에 같은 입력을 보내지 않았다. 선택 P0 화면 0/322, 공급자 0/357, 선택 키맵 0/400이며 별도 보조 팝업 0/14는 독립 항목이다. 공개 Release에는 업로드하지 않았다.
