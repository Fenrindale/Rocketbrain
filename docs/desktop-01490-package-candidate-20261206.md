# Desktop 0.149.0 패키지 후보

2026-12-06. Code OSS 기반 Rocketbrain Desktop **0.149.0**과 내장 확장 **0.299.0**을 Windows x64 설치 파일로 묶었다. 이 단계에서는 파일을 만들고 내용·해시를 확인했으며 설치본을 실행하거나 원본 IntelliJ IDEA·DataGrip 화면에 입력하지 않았다. 공개 릴리스에도 게시하지 않았다.

소스 범위는 [P0 화면 차이](p0-source-audit-delta-156.md), [ClickHouse 설정 원장](datagrip-clickhouse-settings-ledger-156.md), [핵심 기능표 감사](core-flow-feature-status-audit-20261206.md)에 기록했다. Workbench 통합 시험 **385/385** 뒤 기본 프로젝트 위치 집중 시험 **3/3**, ClickHouse 실제 JDK 작업자를 포함한 집중 시험 **7/7**이 통과했다. 확장 빌드와 VSIX **41개 파일**의 payload·CRC도 확인했다. 중간 통합 소스의 전체 오프라인 시험은 **4,006 통과·328 건너뜀·실패 0**이었으며 최종 소스의 공개 CI 결과와 구분한다.

| 산출물 | SHA-256 |
| --- | --- |
| `rocketbrain-0.299.0.vsix` | `7783ecdcbc26becfdac6e8fae21aa642a3548cfbb8b7b69a62d256ca30250bef` |
| `RocketbrainDesktop-0.149.0-win32-x64-setup.exe` | `df3aa84699afa790bf526f87e54be533d119d0a048b55d8afd3d4b6c3d213223` |
| 설치 파일 내부 Workbench | `3ab9cf736164a784a026a757e5dfa63e2a8c4196db60688726f228d52dbecea3` |

패키지 영수증은 `D:\Rocketbrain-CodeOSS\packages\qa-01490-source157-20261206\desktop-package-receipt.json`에 있다. VSIX와 설치 파일의 SHA-256은 별도로 다시 계산해 영수증과 일치했다. 공개 소스 점검은 **5,069개 파일·실패 0**으로 통과했다.

Windows 잠금 해제 완료 알림 전이므로 격리 설치와 원본·설치본의 같은 입력 화면 비교는 실행하지 않았다. P0 화면 **0/322**, 공급자 연결 **0/357**, 선정 키맵 **0/400**, 별도 팝업 **0/14** 수락은 그대로다. 실제 ClickHouse 서버 연결, `No auth`의 실서버 인증, Project Window 메뉴의 표시·클릭, SVG 아이콘 대화상자, 시작 복원과 File > Open 초기 위치는 설치본과 원본에서 확인해야 한다.
