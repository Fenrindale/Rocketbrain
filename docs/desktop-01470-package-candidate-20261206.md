# Desktop 0.147.0 격리 설치 후보

2026-12-06. Code OSS 1.143.1 기반 Rocketbrain Desktop 0.147.0과 내장 확장 0.297.0을 `D:\Rocketbrain-CodeOSS\qa-install-01470-integration-r2`에 별도 설치했다. 첫 격리 후보 뒤 DynamoDB Local의 `localhost`를 숫자 루프백 주소로 고정해 설치본을 다시 만들었다. 기존 Windows 등록 설치본 0.59.0은 변경하지 않았다.

이번 후보에는 New Module의 Windows 경로 대소문자 처리, Editor Tabs Left/Right와 탭 수 제한·Close unchanged, DynamoDB Local 읽기 전용 연결 경로가 포함된다. 설치 파일을 만들기 전 통합 Workbench 시험 **367/367**, 집중 시험 **23/23**이 통과했고, 공식 DynamoDB Local 3.3.2 실서버 시험 **1/1**이 다시 통과했다. 실서버 첫 시험은 서버가 포트를 열기 전에 시작해 연결에 실패했고, 리스너가 준비된 뒤 재실행하여 통과했다. DynamoDB Local 시험용 서버와 임시 테이블은 종료·삭제했다. 확장 VSIX **41개 파일**의 내용·CRC가 검사되었다.

| 산출물 | SHA-256 |
| --- | --- |
| `rocketbrain-0.297.0.vsix` | `ed888820790d2a109c679ca99c82756a4de88001e532d01eaffd1c4451822940` |
| `RocketbrainDesktop-0.147.0-win32-x64-setup.exe` | `66cb3b287eb6ace805dfab699599b72a79edbaf383fb77c647b448bd82588104` |
| 격리 설치본 Workbench | `8bf4ba897760a61ae88e17d4f47f6f58ece4e03f6a7bd9957273cd934cdf2638` |

영수증은 `D:\Rocketbrain-CodeOSS\packages\qa-01470-integration-r2-20261206\desktop-package-receipt.json`에 있다. 설치본의 내장 확장 버전은 0.297.0이고 Workbench 해시는 영수증과 일치한다. Windows 잠금 해제 알림 전에는 원본 또는 설치본 화면에 입력하지 않았다. 원본·설치본 동일 입력 수락은 P0 화면 **0/322**, 공급자 연결 **0/357**, 선정 키맵 **0/400**, 별도 팝업 **0/14** 그대로다. 이 후보는 릴리스 채널에 발행하지 않았다.
