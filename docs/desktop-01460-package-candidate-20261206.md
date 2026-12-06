# Desktop 0.146.0 격리 설치 후보

2026-12-06. 고정 Code OSS 1.143.1/VSCodium 1.143.17232 기반, 내장 확장 0.296.0. [소스 범위](desktop-01460-source-status-20261206.md)를 포함한다.

| 산출물 | 경로 | SHA-256 |
| --- | --- | --- |
| VSIX | `D:\Workspace\Rocketbrain-source-139-integrate\rocketbrain-0.296.0.vsix` | `66650b8d52937e2d7dc6ac24e8ea9aea365c67a54ea8069d60f9eeb74c40c63e` |
| Windows 설치 파일 | `D:\Rocketbrain-CodeOSS\artifacts\desktop-01460-source-20261206-final\RocketbrainDesktop-0.146.0-win32-x64-setup.exe` | `1fa8ea00e823fc665dd823c1c60fef357ae32fdf254ba5372ee773e1194fccf7` |

VSIX 41파일의 내용과 ZIP CRC를 확인했다. 설치 파일은 **219,019,380바이트**이며 패키징 영수증과 일치한다. `D:\Rocketbrain-CodeOSS\qa-install-01460-source-final`에 격리 설치했고 `product.json`의 Desktop 0.146.0·내장 확장 0.296.0 및 격리 표식을 확인했다. 설치된 Workbench SHA-256 `288fda6db06fea892c67965c7b4e3ec755de22de28931e5685f8ed737afb63aa`는 영수증과 같다. 번들에 Java 선언 이동 진단, 하단 Editor Tabs, Project New Module 경로가 들어 있다. 격리 설치 전후 Windows 등록 Rocketbrain 바로가기와 제거 정보는 같고 등록 버전은 0.59.0이다.

이 후보는 공개 GitHub Release가 아니다. 잠금 해제 완료 통지 전이라 원본·설치본의 같은 화면 입력은 검증하지 않았다. 쌍 수락은 P0 화면 **0/322**, 공급자 연결 **0/357**, 선정 키맵 **0/400**, 별도 팝업 **0/14**다.
