# Desktop 0.113.0 격리 설치 후보

2026-12-05. 고정 Code OSS 1.143.1/VSCodium 1.143.17232 기반, 내장 확장 0.264.0. [소스 범위](desktop-01130-source-status-20261205.md)의 DataGrip Database 선택 스키마 검색을 포함한다.

| 산출물 | 경로 | SHA-256 |
| --- | --- | --- |
| VSIX | D:\Rocketbrain-CodeOSS\artifacts\desktop-01130-source-20261205\rocketbrain-0.264.0.vsix | 3e1b908d63e114d6b71ffe94bf2637a05cfc746fb609472d24c1e373631bfb6a |
| Windows 설치 파일 | D:\Rocketbrain-CodeOSS\artifacts\desktop-01130-source-20261205\RocketbrainDesktop-0.113.0-win32-x64-setup.exe | de05eb5f9d0718791fa5d3d252e3836dd95163ef0d4c5ca4231094305e3413dd |

VSIX 41개 파일의 빌드 내용·ZIP CRC를 확인했다. 설치 파일은 218,874,104바이트다. `D:\Rocketbrain-CodeOSS\qa-install-01130-source`에 기존 등록 설치본과 분리해 설치했다. 설치된 Workbench SHA-256 `406da3ff5733c940c2db06bc7eabfe1a7f8c7450e9c98b0f3cee9c51398e14dd`, 내장 확장 manifest `21fd7a2fd69ef3b32a1c9c6e5d9c57649d2387377ea680debacee7784026d654`, 확장 bundle `b608d8cd12b791fc2d76b661de92fab82ad00dcb0ba5360d952cf3e91322ff83`을 확인했다. Workbench·manifest는 패키지 영수증과, bundle은 소스 빌드 출력과 일치한다. 업데이트 메타데이터의 설치 파일 이름·크기·해시도 영수증과 일치했다. 등록된 0.59.0 바로가기·제거 등록은 바뀌지 않았다.

이 검사는 설치 파일과 내장 소스의 일치 여부에 한정된다. 원본 IntelliJ·DataGrip과 격리 Rocketbrain에 같은 입력을 보내지 않았다. 기존 선택 P0 화면 0/322, 공급자 0/357, 선택 키맵 0/400이며 [추가 팝업 후보](datagrip-popup-screen-candidates-111.md) 0/14는 별도다. 공개 Release에는 업로드하지 않았다.
