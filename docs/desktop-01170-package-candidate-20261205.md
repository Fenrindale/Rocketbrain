# Desktop 0.117.0 격리 설치 후보

2026-12-05. 고정 Code OSS 1.143.1/VSCodium 1.143.17232 기반, 내장 확장 0.268.0. [소스 범위](desktop-01170-source-status-20261205.md)의 네이티브 체크 메뉴, SQLite 콘솔 바인딩, 대형 Maven·Gradle 가져오기 변경을 포함한다.

| 산출물 | 경로 | SHA-256 |
| --- | --- | --- |
| VSIX | D:\Rocketbrain-CodeOSS\artifacts\desktop-01170-source-20261205\rocketbrain-0.268.0.vsix | 2a1e49e9fe5cec6a76a56aafdf22b8c7d0a8f4ba6eb554ab3b6f3cd3df6c6f4a |
| Windows 설치 파일 | D:\Rocketbrain-CodeOSS\artifacts\desktop-01170-source-20261205\RocketbrainDesktop-0.117.0-win32-x64-setup.exe | ca3773d0793cf6572397f8e133c98f5c964b94ba83cbd294b705b5550de48b7b |

VSIX 41개 파일의 빌드 내용·ZIP CRC를 확인했다. 설치 파일은 218,879,104바이트다. `D:\Rocketbrain-CodeOSS\qa-install-01170-source`에 기존 등록 설치본과 분리해 설치했다. 설치된 Workbench SHA-256 `328f9d10685e41229b5d426b835db59abf60d87b1ff40558e02e0c5497b86978`, 내장 확장 manifest `c24fe80a0a5634c2dcacb42c9ab1a1db6fdbfa2e5e2a0337081bb4e89199fdc8`, 확장 bundle `ccee4419e57f6bde3a915b9b3178e28b391bd3f55878e6ee3b7e02ba3b4dc841`을 확인했다. Workbench·manifest는 패키지 영수증과, bundle은 소스 빌드 출력과 일치한다. 업데이트 메타데이터의 설치 파일 이름·크기·해시도 영수증과 일치했다. 설치된 Workbench에서 `keepRocketbrainToggleMenuOpen`, `refreshCheckedItems`, 해당 Appearance 저장 키를 확인했다. 격리 설치 스크립트는 등록된 0.59.0 바로가기·제거 등록이 바뀌지 않았음을 확인했다.

이 검사는 내용과 패치 포함 여부에 한정된다. 원본 IntelliJ·DataGrip과 Rocketbrain 설치본에 같은 입력을 보내지 않았다. 선택 P0 화면 0/322, 공급자 0/357, 선택 키맵 0/400이며 별도 보조 팝업 0/14는 독립 항목이다. 공개 Release에는 업로드하지 않았다.
