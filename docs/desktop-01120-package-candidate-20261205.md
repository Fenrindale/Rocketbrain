# Desktop 0.112.0 격리 설치 후보

2026-12-05. 고정 Code OSS 1.143.1/VSCodium 1.143.17232 기반, 내장 확장 0.263.0. [소스 범위](desktop-01120-source-status-20261205.md)의 DataGrip 종류 검색·함수 실행, Enterprise JDT source shadow 검증과 Java 완성 편집 경로가 포함된다.

| 산출물 | 경로 | SHA-256 |
| --- | --- | --- |
| VSIX | D:\Rocketbrain-CodeOSS\artifacts\desktop-01120-source-20261205\rocketbrain-0.263.0.vsix | 72b727d58fdeacf6bf8532d1100e93365a514a1f8a7bd18f5cea04c7000cfc28 |
| Windows 설치 파일 | D:\Rocketbrain-CodeOSS\artifacts\desktop-01120-source-20261205\RocketbrainDesktop-0.112.0-win32-x64-setup.exe | 34617113fceaf19a6fd3362632278c788983875d6021c6f054ea8ef0601b6933 |

VSIX 41개 파일의 빌드 내용·ZIP CRC를 확인했다. 설치 파일은 218,871,977바이트다. `D:\Rocketbrain-CodeOSS\qa-install-01120-source`에 기존 등록 설치본과 분리해 설치했다. 설치된 Workbench SHA-256 `b7cf32e1f8cf12ab1921fc63b0376ee67545d520b00ee434bd8e49ae4826171c`, 내장 확장 manifest `e96a8ebdce540a5d2aac92e790da7088ad7f7bbdeddf6c146e42ef79ba1cb84e`, 확장 bundle `15175683d8ef45d21f71eb791ee8d6bea368237508f778a58f852a2585051685`를 확인했다. Workbench·manifest는 패키지 영수증과, bundle은 소스 빌드 출력과 일치한다. 업데이트 메타데이터의 설치 파일 이름·크기·해시도 영수증과 일치했다. 등록된 0.59.0 바로가기·제거 등록은 바뀌지 않았다.

이 검사는 설치 파일과 내장 소스의 일치 여부에 한정된다. 원본 IntelliJ·DataGrip과 격리 Rocketbrain에 같은 입력을 보내지 않았다. 기존 선택 P0 화면 0/322, 공급자 0/357, 선택 키맵 0/400이며 [추가 팝업 후보](datagrip-popup-screen-candidates-111.md) 0/14는 별도다. 공개 Release에는 업로드하지 않았다.
