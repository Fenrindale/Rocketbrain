# Desktop 0.145.0 격리 설치 후보

2026-12-06. 고정 Code OSS 1.143.1/VSCodium 1.143.17232 기반, 내장 확장 0.295.0. [소스 범위](desktop-01450-source-status-20261206.md)를 포함한다.

| 산출물 | 경로 | SHA-256 |
| --- | --- | --- |
| VSIX | `D:\Workspace\Rocketbrain-source-139-integrate\rocketbrain-0.295.0.vsix` | `b67b99ea561fc98cd3643c810aea537bb6d50c9bdc81fb2820ccfd0c7b28c7d9` |
| Windows 설치 파일 | `D:\Rocketbrain-CodeOSS\artifacts\desktop-01450-source-20261206-final\RocketbrainDesktop-0.145.0-win32-x64-setup.exe` | `7f24f752194208261229dcb455333ad1155f19488bdd2425b9d332a001e20f1f` |

VSIX 41파일의 내용과 ZIP CRC를 확인했다. 설치 파일은 **219,010,666바이트**이며 패키징 영수증과 일치한다. `D:\Rocketbrain-CodeOSS\qa-install-01450-source-final`에 격리 설치했고 `product.json`의 Desktop 0.145.0·내장 확장 0.295.0 및 격리 표식을 확인했다. 설치된 Workbench SHA-256 `d788ee72634b4a149a408f2a56c60839e4c81576f550b3300ba0cd2c29beb5bf`는 영수증과 같다. 실제 번들에는 LocalDB 명칭·인스턴스 명령과 Editor Tabs 코어 정책 키가 포함된다. 격리 설치 전후 Windows 등록 Rocketbrain 바로가기와 제거 정보는 동일했다.

이 후보는 공개 GitHub Release가 아니다. 잠금 해제 완료 통지 전이라 원본·설치본의 같은 화면 입력은 검증하지 않았다. 쌍 수락은 P0 화면 **0/322**, 공급자 연결 **0/357**, 선정 키맵 **0/400**, 별도 팝업 **0/14**다.
