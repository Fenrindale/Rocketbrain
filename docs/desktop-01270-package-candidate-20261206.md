# Desktop 0.127.0 격리 설치 후보

2026-12-06. 고정 Code OSS 1.143.1/VSCodium 1.143.17232 기반, 내장 확장 0.278.0. [이번 소스 범위](desktop-01270-source-status-20261206.md)를 포함한다.

| 산출물 | 경로 | SHA-256 |
| --- | --- | --- |
| VSIX | `D:\Rocketbrain-CodeOSS\artifacts\desktop-01270-source-20261206\rocketbrain-0.278.0.vsix` | `82c521f69f883659dd5321d07a50bc83e308a7d4d87816faf50342f11f2fd3aa` |
| Windows 설치 파일 | `D:\Rocketbrain-CodeOSS\artifacts\desktop-01270-source-20261206\RocketbrainDesktop-0.127.0-win32-x64-setup.exe` | `3c706fea5950ce28419f2bdae2195a973a9befa8cd53b62123efb7def33ecf35` |

VSIX 41개 파일의 내용과 ZIP CRC를 확인했다. 설치 파일은 218,920,546바이트다. `D:\Rocketbrain-CodeOSS\qa-install-01270-source`에 격리 설치했고 표식과 내장 확장 버전 0.278.0을 확인했다. 설치 스크립트는 등록 앱과 시작 메뉴 항목의 전후 상태가 같음을 확인했다. 등록 앱은 여전히 0.59.0이다.

설치본 Workbench SHA-256은 `93b712e2d8e1a8152ba53759eea5c66dfe3da4f37246a3ce1b3f2be2b0ae560f`, 내장 확장 manifest는 `735b1a88d3fae3191a15c051adcadac462624459442727cec4a0db8b01a94aa4`로 포장 영수증과 일치한다. 설치 확장 bundle `55414ee7fb55fa109ff412c61bc2f98aa1035128800932b617543ba61c98d71d`와 결과 UI bundle `cca9bebce793c6b2a3376f94553d77aa1076ef87d7ddea06e028a1136ff3e29b`는 소스 빌드와 일치한다. 업데이트 메타데이터의 파일명·크기·해시도 설치 파일과 일치한다. 설치 파일은 개발 채널의 서명되지 않은 후보이며 공개 Release에 올리지 않았다.

원본 IntelliJ·DataGrip 및 Rocketbrain 설치본에 이번 후보의 버튼·키·포인터 입력을 보내지 않았다. Windows 잠금 해제 완료 통지 후 [0.127 동일 입력 계획](ui-paired-next-input-plan-127.md)에 따라 비교한다.
