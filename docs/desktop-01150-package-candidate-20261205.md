# Desktop 0.115.0 격리 설치 후보

2026-12-05. 고정 Code OSS 1.143.1/VSCodium 1.143.17232 기반, 내장 확장 0.266.0. [소스 범위](desktop-01150-source-status-20261205.md)의 Create Test·Project Structure·Status Bar Widgets·Clone 알림·Reload 변경이 포함된다.

| 산출물 | 경로 | SHA-256 |
| --- | --- | --- |
| VSIX | D:\Rocketbrain-CodeOSS\artifacts\desktop-01150-source-20261205\rocketbrain-0.266.0.vsix | 6c0f98118d99a98e14b536f886a9d4c2d4724fdbe52eab141fb892b89f7d8408 |
| Windows 설치 파일 | D:\Rocketbrain-CodeOSS\artifacts\desktop-01150-source-20261205\RocketbrainDesktop-0.115.0-win32-x64-setup.exe | fe9ee831a57e2e58765b202fcfdc7167bf4b99b38ce2642c101842c6ec8da707 |

VSIX 41개 파일의 빌드 내용·ZIP CRC를 확인했다. 설치 파일은 218,877,593바이트다. `D:\Rocketbrain-CodeOSS\qa-install-01150-source`에 기존 등록 설치본과 분리해 설치했다. 설치된 Workbench SHA-256 `5865c236f686245cd554dd27477223879b8a7e76c23daa6dcd1f587e36dca572`, 내장 확장 manifest `eed11b5bdfcf59142f07dd18afe7280616d8eaef194a4a00bde10274a2c4cc45`, 확장 bundle `2759eec9762db34bcc682efb281e2bece358534c7cced36fb8787e1eefbac917`을 확인했다. Workbench·manifest는 패키지 영수증과, bundle은 소스 빌드 출력과 일치한다. 업데이트 메타데이터의 설치 파일 이름·크기·해시도 영수증과 일치했다. 격리 설치 스크립트는 등록된 0.59.0 바로가기·제거 등록이 바뀌지 않았음을 확인했다.

이 검사는 설치 파일과 내장 소스의 일치 여부에 한정된다. Windows 잠금 해제 완료 통지 전이라 원본 IntelliJ·DataGrip과 격리 Rocketbrain에 같은 입력을 보내지 않았다. 기존 선택 P0 화면 0/322, 공급자 0/357, 선택 키맵 0/400이며 [추가 팝업 후보](datagrip-popup-screen-candidates-111.md) 0/14는 별도다. 공개 Release에는 업로드하지 않았다.
