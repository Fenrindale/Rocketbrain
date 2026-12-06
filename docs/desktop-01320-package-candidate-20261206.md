# Desktop 0.132.0 격리 설치 후보

2026-12-06. 고정 Code OSS 1.143.1/VSCodium 1.143.17232 기반, 내장 확장 0.283.0. [이번 소스 범위](desktop-01320-source-status-20261206.md)를 포함한다.

| 산출물 | 경로 | SHA-256 |
| --- | --- | --- |
| VSIX | `D:\Rocketbrain-CodeOSS\artifacts\desktop-01320-source-20261206\rocketbrain-0.283.0.vsix` | `e85541dcfc345b6226adfd725432ecb8ca4216c10fca191a8c77333b015abf88` |
| Windows 설치 파일 | `D:\Rocketbrain-CodeOSS\artifacts\desktop-01320-source-20261206\RocketbrainDesktop-0.132.0-win32-x64-setup.exe` | `e134e0420869d1e6f772b2866a0bbac5a47c7c735af6a3e7160b93eb4bba34af` |

VSIX 41개 파일의 내용과 ZIP CRC를 확인했다. 이전 후보의 확장 번들은 19,915,345바이트였고 이번 것은 19,942,722바이트다. 전체 파일 검증의 크기 제한을 19MiB에서 20MiB로 올린 뒤에도 같은 내용·CRC 검사를 적용했다. 설치 파일은 218,937,770바이트이며 업데이트 메타데이터의 파일명·크기·해시와 일치한다.

`D:\Rocketbrain-CodeOSS\qa-install-01320-source`에 격리 설치했고 Desktop 0.132.0 및 확장 0.283.0을 확인했다. 설치 Workbench SHA-256 `104081c65097479fb9c716c7b7f7eadc9f10a889d31980a8b42954fb591faf15`, 내장 확장 manifest `c9e1097c3c099f70e668ed915490d0055360691fdee75e05d88baa18980715f0`, 내장 확장 bundle `292e22edb3f2e376bc979f7800033d80eff1eb318cd2f1af07c94ddbce8c668e`이 포장 영수증 및 소스 빌드와 일치한다. 등록 앱 0.59.0은 유지됐다.

이 파일은 개발 채널의 서명되지 않은 격리 후보이며 공개 Release에 올리지 않았다. Windows 잠금 해제 완료 통지 전에는 원본 IntelliJ·DataGrip이나 Rocketbrain 설치본에 이번 후보의 버튼·키·포인터 입력을 보내지 않았다. 원본과 설치본의 동일 입력 수락은 아직 0건이다.
