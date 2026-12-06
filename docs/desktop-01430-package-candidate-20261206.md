# Desktop 0.143.0 격리 설치 후보

2026-12-06. 고정 Code OSS 1.143.1/VSCodium 1.143.17232 기반, 내장 확장 0.293.0. [소스 범위](desktop-01430-source-status-20261206.md)를 포함한다.

| 산출물 | 경로 | SHA-256 |
| --- | --- | --- |
| VSIX | `D:\Workspace\Rocketbrain-source-139-integrate\rocketbrain-0.293.0.vsix` | `608c6f5364653a8f59a0a369baada2dd03e96e328ddeeab62c904d10a1cb2d22` |
| Windows 설치 파일 | `D:\Rocketbrain-CodeOSS\artifacts\desktop-01430-source-20261206-final\RocketbrainDesktop-0.143.0-win32-x64-setup.exe` | `4a0950c47c19b94d9238900ffb422ebbb479ea66a4696716c2d6256aa90ed9a3` |

VSIX 41파일의 내용과 ZIP CRC를 확인했다. 설치 파일은 **219,006,266바이트**이며 패키징 영수증의 크기·해시와 일치한다. `D:\Rocketbrain-CodeOSS\qa-install-01430-source-final`에 격리 설치했고 `product.json`의 Desktop 0.143.0·내장 확장 0.293.0과 격리 표식을 확인했다. 설치된 Workbench SHA-256 `bf3a542d5ed59119e4e894857e03f2b63d78802f2dec004015a627f8f91cf9c8`은 영수증과 같다. 등록된 Rocketbrain의 바로가기·제거 정보는 설치 검사 전후 동일했다.

이 후보는 공개 GitHub Release가 아니다. Windows 잠금 해제 알림 전이라 실행 중 UI 입력 검증은 수행하지 않았다. 원본과 설치본의 같은 입력 수락은 P0 화면 **0/322**, 공급자 연결 **0/357**, 선정 키맵 **0/400**, 별도 팝업 **0/14**다.
