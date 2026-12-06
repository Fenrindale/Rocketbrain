# Desktop 0.141.0 격리 설치 후보

2026-12-06. 고정 Code OSS 1.143.1/VSCodium 1.143.17232 기반, 내장 확장 0.291.0. [소스 범위](desktop-01410-source-status-20261206.md)를 포함한다.

| 산출물 | 경로 | SHA-256 |
| --- | --- | --- |
| VSIX | `D:\Rocketbrain-CodeOSS\artifacts\desktop-01410-source-20261206\rocketbrain-0.291.0.vsix` | `277bf8aa7865e45de4683f1ad376009f209b07629bc3ad01579f93ec0742bcf1` |
| Windows 설치 파일 | `D:\Rocketbrain-CodeOSS\artifacts\desktop-01410-source-20261206\RocketbrainDesktop-0.141.0-win32-x64-setup.exe` | `89d52e2cb2021d6e51535ad74da8afa3281787ce50b094420499e8c7f00c0c69` |

VSIX 41개 파일의 내용과 ZIP CRC를 확인했다. 설치 파일은 **218,985,918바이트**이며 패키징 영수증의 버전·해시·크기와 일치한다. `D:\Rocketbrain-CodeOSS\qa-install-01410-source`에 격리 설치했고 내부 `product.json`의 Desktop 0.141.0, 내장 확장 0.291.0, 격리 표식을 확인했다. 설치된 Workbench SHA-256 `b958eb182de5a1de453b9db7f7065a469e3d724e3d2356052f0f395c5ab1f5ea`는 패키징 영수증과 일치한다. 설치 검사 스크립트는 등록 앱의 바로가기·제거 정보가 전후에 동일한지도 확인했다.

이 후보는 공개 GitHub Release가 아니다. 원본·설치본의 같은 버튼·키·포인터 입력 검사는 Windows 잠금 해제 완료 통지 후 진행한다. 현재 쌍 수락은 P0 화면 **0/322**, 공급자 연결 **0/357**, 선정 키맵 **0/400**, 별도 팝업 **0/14**다.
