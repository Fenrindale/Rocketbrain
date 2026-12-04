# Desktop 0.83.0 격리 설치 후보

2026-12-04. Code OSS/VSCodium 고정 기반에 내장 확장 **0.234.0**을 포함해 Desktop **0.83.0**을 포장했다. VSIX 41개 파일의 내용과 ZIP CRC를 검사했고, 설치 파일은 Inno Setup 컴파일을 완료했다.

| 산출물 | 경로 | SHA-256 |
| --- | --- | --- |
| VSIX | `D:\Rocketbrain-CodeOSS\artifacts\desktop-0830-source-20261204\rocketbrain-0.234.0.vsix` | `057a1118d5d3fd38a7a78a5ecabe09a5094dd34778e71046b5c8a0021d36c8e8` |
| Windows 설치 파일 | `D:\Rocketbrain-CodeOSS\artifacts\desktop-0830-source-20261204\RocketbrainDesktop-0.83.0-win32-x64-setup.exe` | `b6078409a0fdddd0fdb9173d52a21f9c1e6670105b3014c2e8d832e11718165b` |

설치 파일은 **218,722,471바이트**로 같은 폴더의 `desktop-package-receipt.json`과 일치한다. `D:\Rocketbrain-CodeOSS\qa-install-0830-source` 격리 설치에서 표식, 제품 버전 **0.83.0**, 내장 확장 **0.234.0**을 확인했다. 설치된 Workbench 해시는 `78136bcd972d57e47f80311620ed82ec1d7631e63ddb2b331273e651a62203d2`, 확장 manifest는 `6e706c71e8c5800d2d575979760843550796846ae1fef8da681f95e7b2e6a66e`, 실행 bundle은 `9ba019c0bc7b9d90789dcdb337e430c8e626a4a720a580821cf02396515f700b`이며 각각 포장 영수증이나 현재 소스 빌드와 일치한다. 기존 시작 메뉴 등록본 **0.59.0**은 교체하지 않았다.

이 검사는 **패키지 무결성과 버전**을 확인한다. 원본 IntelliJ·DataGrip과 격리 설치본에서 같은 마우스·키 입력을 넣은 기능 수락은 이번에 하지 않았다. 선택 화면 계약 **0/322**, DB 공급자 연결 **0/357**을 유지한다.
