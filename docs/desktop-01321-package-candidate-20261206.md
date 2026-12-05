# Desktop 0.132.1 격리 설치 후보

2026-12-06. 고정 Code OSS 1.143.1/VSCodium 1.143.17232 기반, 내장 확장 0.283.1. [이번 소스 수정](desktop-01321-source-status-20261206.md)을 포함한다.

| 산출물 | 경로 | SHA-256 |
| --- | --- | --- |
| VSIX | `D:\Rocketbrain-CodeOSS\artifacts\desktop-01321-source-20261206\rocketbrain-0.283.1.vsix` | `87472584a9e299c11e77c9bdbdabec2632fcbc2b8603fc5a80c6fb69784d0df1` |
| Windows 설치 파일 | `D:\Rocketbrain-CodeOSS\artifacts\desktop-01321-source-20261206\RocketbrainDesktop-0.132.1-win32-x64-setup.exe` | `cc6d55536e3b443623a2470c5c72264819b0a35ef538b0a34f63971d4a31e537` |

VSIX 41개 파일의 내용과 ZIP CRC를 확인했다. 설치 파일은 218,937,932바이트로 업데이트 메타데이터의 파일명·크기·해시와 일치한다. `D:\Rocketbrain-CodeOSS\qa-install-01321-source`에 격리 설치했고 Desktop 0.132.1 및 확장 0.283.1을 확인했다.

설치 Workbench SHA-256 `104081c65097479fb9c716c7b7f7eadc9f10a889d31980a8b42954fb591faf15`, 내장 확장 manifest `9824eab6a861189aa4a5f02a76eb9a8a4a362d9cef86cbb4e43ef4a0b2a11616`, 내장 확장 bundle `f8573a2e96589ad3602206ba7589d6fc696b4192abb814f3cff6bfd4b58b9673`이 포장 영수증 및 소스 빌드와 일치한다. 등록 앱 0.59.0은 유지됐다.

이 파일은 개발 채널의 서명되지 않은 격리 후보이며 공개 Release에 올리지 않았다. Windows 잠금 해제 완료 통지 전에는 원본 IntelliJ·DataGrip이나 Rocketbrain 설치본에 이번 후보의 버튼·키·포인터 입력을 보내지 않았다. 원본과 설치본의 동일 입력 수락은 아직 0건이다.
