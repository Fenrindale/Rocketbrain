# Desktop 0.123.0 격리 설치 후보

2026-12-06. 고정 Code OSS 1.143.1/VSCodium 1.143.17232 기반, 내장 확장 0.274.0. [이번 소스 범위](desktop-01230-source-status-20261206.md)를 포함한다.

| 산출물 | 경로 | SHA-256 |
| --- | --- | --- |
| VSIX | D:\Rocketbrain-CodeOSS\artifacts\desktop-01230-source-20261206\rocketbrain-0.274.0.vsix | `eaf990bee0eb7829979b53f5179dc383816b917fb2d2e00a97c6662388c1c615` |
| Windows 설치 파일 | D:\Rocketbrain-CodeOSS\artifacts\desktop-01230-source-20261206\RocketbrainDesktop-0.123.0-win32-x64-setup.exe | `615e8220dc861b70fee9ab89294cb22e81ef74a4d4a0d92a700a3b4887539d04` |

VSIX 41개 파일의 내용과 ZIP CRC를 확인했다. 설치 파일은 218,897,302바이트다. `D:\Rocketbrain-CodeOSS\qa-install-01230-source`에 격리 설치했고 설치 표식과 내장 확장 0.274.0을 확인했다. 설치 스크립트가 등록 앱과 시작 메뉴 항목의 전후 동일성을 검사했다. 설치본 Workbench SHA-256은 `035e645cbc4787fe0bd0252769cb478ddbc4e691595010e37820672f3e31d6e9`, 내장 확장 manifest는 `44afc7d1e14604e00ab3ace7740a694cef5c20240f2dc38b7bd582702119c0a0`, 확장 bundle은 `a0b0c066873f98fabd7221dc1bd22812bb3de7a4a3ce316bed20353dec04d923`, 결과 UI bundle은 `42a753289793c8afaa18b80b82892a820fefaa0c48049ceff9b6a7a0a0ec352a`다. Workbench·manifest는 포장 영수증과, 두 bundle은 현재 소스 빌드와 일치한다. 업데이트 메타데이터의 설치 파일명·크기·해시도 일치한다.

원본 IntelliJ·DataGrip 및 Rocketbrain 설치본에 이번 후보의 버튼·키·포인터 입력을 보내지 않았다. Windows 잠금 해제 완료 통지를 받으면 실제 설치본에서 Ctrl+클릭, Enterprise 가져오기, DuckDB 연결 선택지와 DB 신뢰 승인 팝업을 우선 대조한다. 공개 Release에는 업로드하지 않았다.
