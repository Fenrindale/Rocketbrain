# Desktop 0.81.0 격리 설치 후보

2026-12-04. 고정 Code OSS/VSCodium ZIP과 Rocketbrain 내장 확장 **0.232.0**을 Desktop **0.81.0**으로 포장했다. GitHub Release에는 게시하지 않았다.

| 산출물 | 경로 | SHA-256 |
| --- | --- | --- |
| VSIX | `D:\Rocketbrain-CodeOSS\artifacts\desktop-0810-source-20261204\rocketbrain-0.232.0.vsix` | `2c01d8f425de4af6236dde653a8cfbb3906989f49554ca67c0a10820dd87c842` |
| 설치 파일 | `D:\Rocketbrain-CodeOSS\artifacts\desktop-0810-source-20261204\RocketbrainDesktop-0.81.0-win32-x64-setup.exe` | `3b8259a62ebbeccbcd51b7518bc9f0f635b0e383cf0cac619e35e965446cfa44` |

`node scripts/package.js`는 VSIX 41개 파일의 내용과 ZIP CRC를 확인했다. 설치 파일은 218,716,789바이트이며 같은 산출물 폴더의 `desktop-package-receipt.json`에 기록된 바이트 수·해시와 일치한다. `scripts/install-desktop-qa.ps1`로 새 경로 `D:\Rocketbrain-CodeOSS\qa-install-0810-source`에 격리 설치했다. 설치 표식, Rocketbrain 제품 메타데이터 **0.81.0**, 내장 확장 **0.232.0**, Workbench SHA-256 `159ebd24e84a96b82efc7bd02938d663453f3e3201598001240ed117636ffe13`, 내장 확장 manifest·bundle 해시를 소스/포장 기록과 대조했다. 등록된 시작 메뉴 앱은 여전히 **0.59.0**이며 격리 설치가 이 등록을 변경하지 않았다.

내부 Code OSS 호스트와 Windows PE 버전은 고정 기반 버전 **1.143.17232**이고 Rocketbrain 릴리즈 버전은 별도 `product.json`의 `rocketbrainDesktop.version`과 설치 파일에 **0.81.0**으로 기록된다. 원본 제품과 격리 설치본의 마우스·키 입력은 이번에 수행하지 않았다. 동일 조건 수락은 P0 화면 **0/322**, DB 공급자 연결 **0/357**이다.
