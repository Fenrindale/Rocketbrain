# Desktop 0.121.0 격리 설치 후보

2026-12-05. 고정 Code OSS 1.143.1/VSCodium 1.143.17232 기반, 내장 확장 0.272.0. [이번 소스 범위](desktop-01210-source-status-20261205.md)를 포함한다.

| 산출물 | 경로 | SHA-256 |
| --- | --- | --- |
| VSIX | D:\Rocketbrain-CodeOSS\artifacts\desktop-01210-source-20261205\rocketbrain-0.272.0.vsix | `4e830c9461ddf0214ed37f109746ae5be5b649fb9bcd2afa7ea53ff0355130fe` |
| Windows 설치 파일 | D:\Rocketbrain-CodeOSS\artifacts\desktop-01210-source-20261205\RocketbrainDesktop-0.121.0-win32-x64-setup.exe | `cc311354cfc444e86680c6d7b9dcf846fc4c15c77cc51176b4933549d4f5e956` |

VSIX 41개 파일의 내용과 ZIP CRC를 검사했다. 설치 파일은 218,893,477바이트다. `D:\Rocketbrain-CodeOSS\qa-install-01210-source`에 격리 설치했고 설치 표식, 내장 확장 0.272.0, 등록 앱 0.59.0의 유지 상태를 확인했다. 설치본 Workbench SHA-256 `e26c600942a6e4a94391409e47596052c474342e498a568c86e8b19ed891467e`, 내장 확장 manifest `2420bd5975f68e44f5f78267c2b4223f30eedae394d83064a1f5cfc8209926d3`, 확장 bundle `ffeafb933a2491f679606d22c9292b78050052b7077466f1fac9e1db2274a98e`, 결과 UI bundle `42a753289793c8afaa18b80b82892a820fefaa0c48049ceff9b6a7a0a0ec352a`다. Workbench·manifest는 포장 영수증과, 두 bundle은 현재 소스 빌드와 일치한다. 업데이트 메타데이터의 파일명·크기·해시도 설치 파일과 일치한다.

원본 IntelliJ·DataGrip 및 Rocketbrain 설치본에 이번 후보의 버튼·키·포인터 입력을 보내지 않았다. 선택 P0 화면 0/322, 공급자 0/357, 선택 키맵 0/400, 별도 제안 팝업 0/14를 유지한다. 공개 Release에는 업로드하지 않았다.
