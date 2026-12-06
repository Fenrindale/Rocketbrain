# Desktop 0.140.0 격리 설치 후보

2026-12-06. 고정 Code OSS 1.143.1/VSCodium 1.143.17232 기반, 내장 확장 0.290.0. [소스 범위](desktop-01400-source-status-20261206.md)를 포함한다.

| 산출물 | 경로 | SHA-256 |
| --- | --- | --- |
| VSIX | `D:\Rocketbrain-CodeOSS\artifacts\desktop-01400-source-20261206\rocketbrain-0.290.0.vsix` | `fd90a3fb7ac98cfafeb42a531083b9e7d89e60eac5a3fdccf8f1c182ef872038` |
| Windows 설치 파일 | `D:\Rocketbrain-CodeOSS\artifacts\desktop-01400-source-20261206\RocketbrainDesktop-0.140.0-win32-x64-setup.exe` | `dabf832c6427b1c4924b01d017301e443dda23c5c7d41d4a9f2fb6d7ed85e53a` |

VSIX 41개 파일의 내용과 ZIP CRC를 확인했다. 설치 파일은 218,978,621바이트이고 패키징 영수증의 버전·해시·크기와 일치한다. `D:\Rocketbrain-CodeOSS\qa-install-01400-source`에 격리 설치했고 내부 `product.json`의 Desktop 0.140.0, 내장 확장 0.290.0, 격리 표식을 확인했다. 격리 Workbench SHA-256 `9cae45ae7fc816e0ea22e4e1b4ac73681b11788dc3ae32bb4be38da96822bbb2`는 패키징 영수증과 일치한다. 등록 앱 0.59.0의 설치 정보는 격리 설치 전후 동일했다.

이 후보는 공개 GitHub Release가 아니다. 원본·설치본의 같은 버튼·키·포인터 입력 검사는 Windows 잠금 해제 완료 통지 후 진행한다. 현재 쌍 수락은 P0 화면 0/322, 공급자 연결 0/357, 선정 키맵 0/400, 별도 팝업 0/14다.
