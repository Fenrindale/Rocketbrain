# Desktop 0.132.2 격리 설치 후보

2026-12-06. 고정 Code OSS 1.143.1/VSCodium 1.143.17232 기반, 내장 확장 0.283.2. [이번 소스 수정](desktop-01322-source-status-20261206.md)을 포함한다.

| 산출물 | 경로 | SHA-256 |
| --- | --- | --- |
| VSIX | `D:\Rocketbrain-CodeOSS\artifacts\desktop-01322-source-20261206\rocketbrain-0.283.2.vsix` | `58b91f757f9b7fc70cc2fb278017449cc8ccb088fa6d0a99b905357870058b7b` |
| Windows 설치 파일 | `D:\Rocketbrain-CodeOSS\artifacts\desktop-01322-source-20261206\RocketbrainDesktop-0.132.2-win32-x64-setup.exe` | `cd25832034b27a309ee3d83260c28ce59cca5fc6fc2d39a8277e546d7b0f04b6` |

VSIX 41개 파일의 내용과 ZIP CRC를 확인했다. 설치 파일은 218,938,138바이트로 업데이트 메타데이터의 파일명·크기·해시와 일치한다. `D:\Rocketbrain-CodeOSS\qa-install-01322-source`에 격리 설치했고 Desktop 0.132.2 및 확장 0.283.2를 확인했다.

설치 Workbench SHA-256 `104081c65097479fb9c716c7b7f7eadc9f10a889d31980a8b42954fb591faf15`, 내장 확장 manifest `c57564f66575ed4112af61fa73f470c14bba084735bc49fa701e28fea39ca180`, 내장 확장 bundle `5e0c4a0fbb070c601849c64207443e4c868ce266ce2caa557e6634fbbc96580d`이 포장 영수증 및 소스 빌드와 일치한다. 등록 앱 0.59.0은 유지됐다.

이 파일은 개발 채널의 서명되지 않은 격리 후보이며 공개 Release에 올리지 않았다. Windows 잠금 해제 완료 통지 전에는 원본 IntelliJ·DataGrip이나 Rocketbrain 설치본에 이번 후보의 버튼·키·포인터 입력을 보내지 않았다. 원본과 설치본의 동일 입력 수락은 아직 0건이다.
