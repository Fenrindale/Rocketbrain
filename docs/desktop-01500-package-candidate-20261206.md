# Desktop 0.150.0 패키지 후보

2026-12-06. Code OSS 기반 Rocketbrain Desktop **0.150.0**과 내장 확장 **0.300.0**의 Windows x64 설치 파일을 만들었다. 설치하거나 실행하지는 않았다. 원본 IntelliJ IDEA·DataGrip 화면과 이 설치본의 동일 입력 검증도 아직 없다.

Java Clone은 저장된 기본 프로젝트 위치를 사용하고, GitHub Enterprise Clone은 선택한 계정의 토큰 교체 후 저장소·대상 폴더·옵션을 유지한다. DataGrip Explorer의 F4는 선택한 저장 데이터 소스의 기본 SQL 콘솔을 열며, PostgreSQL·사용자 정의 JDBC·SQL Server·Oracle·ClickHouse에서도 같은 파일을 다시 연다. PostgreSQL·SQL Server·Oracle·ClickHouse는 중앙 설정 저장 후 마지막 저장 소스에 연결하고 실패하면 설정창에서 재시도한다. ClickHouse Projection은 제한된 메타데이터와 서버가 반환한 정의 조각을 읽기 전용으로 표시한다. 이 경로들의 정확한 범위와 남은 차이는 [F4](datagrip-explorer-f4-20261206.md), [저장 후 연결](datagrip-provider-apply-connect-source-158.md), [Projection](datagrip-clickhouse-settings-ledger-156.md), [Enterprise](idea-enterprise-token-retry-158.md)에 기록했다.

통합 집중 시험 **78/78**(실제 JDK 작업자 시험 1건 포함), Workbench 시험 **389/389**, 확장 빌드, VSIX **41개 파일**의 내용·CRC, 공개 소스 점검 **5,086개 파일·실패 0**이 통과했다. [DataGrip 75페이지 대조](datagrip-75-flow-map-158.md)는 42개 후보 흐름 중 35개에 추가 세부 계약이 필요함을 기록하며, 같은 입력 수락을 늘리지 않는다. 216행의 넓은 기능 묶음 판정은 구현 181·부분 17·미구현 6·호스트 제공 12로 유지한다. 직전 0.149 소스의 공개 CI는 [PR #57](https://github.com/Fenrindale/Rocketbrain/pull/57)에서 **10/10 통과**했고, 0.150 소스의 공개 [PR #58](https://github.com/Fenrindale/Rocketbrain/pull/58)도 **10/10 통과**했다.

| 산출물 | SHA-256 |
| --- | --- |
| `rocketbrain-0.300.0.vsix` | `873aef422992d49918ebcca3a6a6f28955a08e064c2195983feca788d1d97813` |
| `RocketbrainDesktop-0.150.0-win32-x64-setup.exe` | `54a15cf94c5c4b9a224a11c4cbd5526ed1803796a1fb4a63d219fe05f317110a` |
| 설치 파일 내부 Workbench | `0839d8541372a53cc40f4be5c8529696d4a8dfee348bfd951fe6a7af1cd9c9a0` |

영수증은 `D:\Rocketbrain-CodeOSS\packages\qa-01500-source158-20261206\desktop-package-receipt.json`에 있다. VSIX·설치 파일의 SHA-256과 설치 파일 크기 **219,055,342바이트**는 별도로 계산해 영수증과 일치했다.

Windows 잠금 해제 완료 통보 전이라 격리 설치, Craft Anything CLI의 원본·설치본 화면 관찰, 실제 ClickHouse·SQL Server·Oracle 서버, Enterprise 만료 토큰 화면 흐름을 실행하지 않았다. P0 화면 **0/322**, 공급자 연결 **0/357**, 선정 키맵 **0/400**, 별도 팝업 **0/14**의 동일 입력 수락은 그대로다. F4로 만든 공급자 콘솔은 DataGrip Files/Project 목록에 아직 표시되지 않으며, ClickHouse Projection의 SQL 이름에서 `Ctrl+B`·`Alt+F7`·전체 검색은 연결되지 않았다. 공개 릴리스도 게시하지 않았다.
