# Desktop 0.111.0 격리 설치 후보

2026-12-05. 고정 Code OSS 1.143.1/VSCodium 1.143.17232 기반, 내장 확장 0.262.0. [소스 범위](desktop-01110-source-status-20261205.md)의 DataGrip 검색·SQL 빠른 정의, Gradle 첫 가져오기 설정과 MySQL/MariaDB 객체 생성 경로가 포함된다.

| 산출물 | 경로 | SHA-256 |
| --- | --- | --- |
| VSIX | D:\Rocketbrain-CodeOSS\artifacts\desktop-01110-source-20261205\rocketbrain-0.262.0.vsix | a4c1c946008275e2d22aaf9c20e6c162ca9477b1849fd104aac156b9a21765e3 |
| Windows 설치 파일 | D:\Rocketbrain-CodeOSS\artifacts\desktop-01110-source-20261205\RocketbrainDesktop-0.111.0-win32-x64-setup.exe | f2c542c898ffe9cbfab7e71c348942fd48637db069a20b2abd3b8e80657527f2 |

설치 파일은 218,868,244바이트다. D:\Rocketbrain-CodeOSS\qa-install-01110-source에 등록 설치본과 분리해 조용히 설치했다. 설치된 Workbench SHA-256 4b9d62f9dcf3749b83d9b89cb1a984fbe96a89867b3fabca234d28e52e9b6f36, 내장 확장 manifest 90b49c7337686eb600089313d5961ab325a018d95e76132a35a4035ae5e9ad24가 패키지 영수증과 일치한다. 설치된 확장 bundle 9c7773bc0f44f9217c11bc41e22ab89b65bf1baa0751bb2422427474b5f89169은 소스 빌드 출력과 일치한다. 업데이트 메타데이터의 설치 파일 이름·크기·해시도 영수증과 일치한다. 격리 설치 과정에서 등록된 0.59.0의 바로가기·제거 등록은 변경되지 않았다.

이는 설치 파일과 내장 소스의 일치 검사다. 원본 IntelliJ·DataGrip과 격리 Rocketbrain에 같은 입력을 보내지 않았다. 기존 선택 P0 화면 0/322, 공급자 0/357, 선택 키맵 0/400이며 [추가 팝업 후보](datagrip-popup-screen-candidates-111.md) 0/14는 별도다. 공개 Release에는 업로드하지 않았다.
