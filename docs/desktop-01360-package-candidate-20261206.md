# Desktop 0.136.0 격리 설치 후보

2026-12-06. 고정 Code OSS 1.143.1/VSCodium 1.143.17232 기반, 내장 확장 0.287.0. [소스 범위](desktop-01360-source-status-20261206.md)를 포함한다.

| 산출물 | 경로 | SHA-256 |
| --- | --- | --- |
| VSIX | `D:\Rocketbrain-CodeOSS\artifacts\desktop-01360-source-20261206\rocketbrain-0.287.0.vsix` | `3359c02dad60a46eefacb5b4cfdd3b0bf40ffc94d41bab57100396e366ae773e` |
| Windows 설치 파일 | `D:\Rocketbrain-CodeOSS\artifacts\desktop-01360-source-20261206\RocketbrainDesktop-0.136.0-win32-x64-setup.exe` | `9e32bcd7874e91ecde5b09af9bf89c5e9abf8a3023dbc839628649429dd1a2d3` |

VSIX 41개 파일의 내용과 ZIP CRC를 확인했다. 설치 파일은 218,955,056바이트로 업데이트 메타데이터의 파일명·크기·해시와 일치한다. `D:\Rocketbrain-CodeOSS\qa-install-01360-source`에 격리 설치했고, 내장 확장 manifest 0.287.0, 제품 버전 0.136.0, 격리 표식을 확인했다. 격리 Workbench SHA-256은 `a2f9ec2da4288c059eb3f4c0fa63d4b53b989c3cb8d1ef3cfbf2c1576c59ee8e`이며 패키징 영수증과 일치한다. 등록 앱 0.59.0은 그대로다.

이 파일은 개발 채널의 서명되지 않은 격리 후보이며 공개 Release에 올리지 않았다. Windows 잠금 해제 완료 통지 전이므로 원본 IntelliJ·DataGrip 및 Rocketbrain 설치본에 이번 후보의 버튼·키·포인터 입력을 보내지 않았다. 원본과 설치본의 동일 입력 수락은 P0 화면 0/322, 공급자 연결 0/357, 선정 키맵 0/400, 별도 팝업 0/14다.

같은 소스의 공개 CI는 10/10 통과했다. 로컬 전체 오프라인 시험의 첫 실행은 Micronaut 재시작 assertion으로 exit 1이었으나 단독 재실행 20회와 두 번째 전체 실행(3,796통과·0실패·323건너뜀)에서는 재현되지 않았다. 원인은 확정하지 않았다.
