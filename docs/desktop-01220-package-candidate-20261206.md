# Desktop 0.122.0 격리 설치 후보

2026-12-06. 고정 Code OSS 1.143.1/VSCodium 1.143.17232 기반, 내장 확장 0.273.0. [이번 소스 범위](desktop-01220-source-status-20261206.md)를 포함한다.

| 산출물 | 경로 | SHA-256 |
| --- | --- | --- |
| VSIX | D:\Rocketbrain-CodeOSS\artifacts\desktop-01220-source-20261206\rocketbrain-0.273.0.vsix | `56e42c00a80a62b28ec8ace664d6edc4fa7707868f0bcceac6894e217a93822b` |
| Windows 설치 파일 | D:\Rocketbrain-CodeOSS\artifacts\desktop-01220-source-20261206\RocketbrainDesktop-0.122.0-win32-x64-setup.exe | `c391ff7c44b2afddfa876f00b27cdc15069bd3f58f2c7a86f063ee0a561f3cd7` |

VSIX 41개 파일의 내용과 ZIP CRC를 확인했다. 설치 파일은 218,895,467바이트다. `D:\Rocketbrain-CodeOSS\qa-install-01220-source`에 격리 설치했고 설치 표식과 내장 확장 0.273.0을 확인했다. 설치 스크립트가 등록 앱과 시작 메뉴 항목의 전후 동일성을 검사했다. 설치본 Workbench SHA-256은 `27f49855d29bbbc83dc22c6c185199b95601e30cbbacbe1bf6ca1e0c8d71ac0d`, 내장 확장 manifest는 `73e9068055610d34debc33bb2f59236d7651d7b01622e1694dd176d7749b9bdf`, 확장 bundle은 `514e6aba56a9cc7e30ab684f27600edadac8f275f3c9442a913903d6179c5882`, 결과 UI bundle은 `42a753289793c8afaa18b80b82892a820fefaa0c48049ceff9b6a7a0a0ec352a`다. Workbench·manifest는 포장 영수증과, 두 bundle은 현재 소스 빌드와 일치한다. 업데이트 메타데이터의 설치 파일명·크기·해시도 일치한다.

원본 IntelliJ·DataGrip 및 Rocketbrain 설치본에 이번 후보의 버튼·키·포인터 입력을 보내지 않았다. Windows 잠금 해제 완료 통지를 받으면 실제 설치본에서 Enterprise 가져오기와 Ctrl+클릭을 우선 대조한다. 공개 Release에는 업로드하지 않았다.
