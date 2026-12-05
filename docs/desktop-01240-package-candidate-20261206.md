# Desktop 0.124.0 격리 설치 후보

2026-12-06. 고정 Code OSS 1.143.1/VSCodium 1.143.17232 기반, 내장 확장 0.275.0. [이번 소스 범위](desktop-01240-source-status-20261206.md)를 포함한다.

| 산출물 | 경로 | SHA-256 |
| --- | --- | --- |
| VSIX | `D:\Rocketbrain-CodeOSS\artifacts\desktop-01240-source-20261206\rocketbrain-0.275.0.vsix` | `557549004011ac3cecb26accde2b1e57984c5666898969311030440ebccabbb5` |
| Windows 설치 파일 | `D:\Rocketbrain-CodeOSS\artifacts\desktop-01240-source-20261206\RocketbrainDesktop-0.124.0-win32-x64-setup.exe` | `cac52437e6756fa38c1b920f0617396cc3050e57536be75499bbdad466674ec2` |

VSIX 41개 파일의 내용과 ZIP CRC를 확인했다. 설치 파일은 218,905,444바이트다. `D:\Rocketbrain-CodeOSS\qa-install-01240-source`에 격리 설치했고 설치 표식과 내장 확장 버전 0.275.0을 확인했다. 설치 스크립트는 등록 앱과 시작 메뉴의 전후 상태가 같음을 확인했으며 등록 앱은 0.59.0으로 남아 있다.

설치본 Workbench SHA-256은 `ff35d2d813eb65182073e9895f24ffca507b08e9629ccd5594c7838a88c635d2`, 내장 확장 manifest는 `d1c907ade0ad99413ab3cb3bccf9866c7af68afbf86fac13478d012c74e5559c`로 포장 영수증과 일치한다. 확장 bundle은 `d513098bf72b2591114b863092337333872fcf28641ea47af3a62f8d3bfb3bcc`, 결과 UI bundle은 `42a753289793c8afaa18b80b82892a820fefaa0c48049ceff9b6a7a0a0ec352a`로 소스 빌드와 일치한다. 업데이트 메타데이터의 설치 파일명·크기·해시도 일치한다. 설치 파일은 개발 채널의 서명되지 않은 후보이며 공개 Release에는 업로드하지 않았다.

원본 IntelliJ·DataGrip 및 Rocketbrain 설치본에 이번 후보의 버튼·키·포인터 입력을 보내지 않았다. Windows 잠금 해제 완료 통지 후 [동일 입력 계획](ui-paired-next-input-plan-124.md)에 따라 Ctrl+클릭, Enterprise 가져오기, Workspace Add·콘솔·결과, SQL Type Info를 먼저 대조한다.
