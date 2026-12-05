# Desktop 0.114.0 격리 설치 후보

2026-12-05. 고정 Code OSS 1.143.1/VSCodium 1.143.17232 기반, 내장 확장 0.265.0. [소스 범위](desktop-01140-source-status-20261205.md)의 Enterprise Gradle Java 소스 루트 관찰 수정이 포함된다.

| 산출물 | 경로 | SHA-256 |
| --- | --- | --- |
| VSIX | D:\Rocketbrain-CodeOSS\artifacts\desktop-01140-source-20261205\rocketbrain-0.265.0.vsix | 8eef2db46d29f8b1797d7da815e2af67f8f49eb9f5141b26e949cc9521b4c14d |
| Windows 설치 파일 | D:\Rocketbrain-CodeOSS\artifacts\desktop-01140-source-20261205\RocketbrainDesktop-0.114.0-win32-x64-setup.exe | 7472b879cbb8a418874624a9c83408d6e404bd83b65e24c676dcaa489f31d8df |

VSIX 41개 파일의 빌드 내용·ZIP CRC를 확인했다. 설치 파일은 218,874,491바이트다. `D:\Rocketbrain-CodeOSS\qa-install-01140-source`에 기존 등록 설치본과 분리해 설치했다. 설치된 Workbench SHA-256 `406da3ff5733c940c2db06bc7eabfe1a7f8c7450e9c98b0f3cee9c51398e14dd`, 내장 확장 manifest `ef960437243af62486c632347ae708b21b0674b9adfa276f5b5728edb24593df`, 확장 bundle `22158232286b0a89ba5cf4775aa6d9ba02385074e22829d5962480784fc555f6`을 확인했다. Workbench·manifest는 패키지 영수증과, bundle은 소스 빌드 출력과 일치한다. 업데이트 메타데이터의 설치 파일 이름·크기·해시도 영수증과 일치했다. 등록된 0.59.0 바로가기·제거 등록은 바뀌지 않았다.

이 검사는 설치 파일과 내장 소스의 일치 여부에 한정된다. 원본 IntelliJ·DataGrip과 격리 Rocketbrain에 같은 입력을 보내지 않았다. 기존 선택 P0 화면 0/322, 공급자 0/357, 선택 키맵 0/400이며 [추가 팝업 후보](datagrip-popup-screen-candidates-111.md) 0/14는 별도다. 공개 Release에는 업로드하지 않았다.
