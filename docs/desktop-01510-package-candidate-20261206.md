# Desktop 0.151.0 패키지 후보

2026-12-06. Code OSS 기반 Rocketbrain Desktop **0.151.0**과 내장 확장 **0.301.0**의 Windows x64 설치 파일을 만들었다. Windows 잠금 해제 통보 전이라 설치하거나 실행하지 않았다. 이 후보와 원본 IntelliJ IDEA·DataGrip에서 같은 화면 입력을 비교하지 않았다.

이번 소스는 저장된 ClickHouse 콘솔의 명시적 테이블·Projection 이름에서 `Ctrl+B`를 누르면 현재 연결과 관찰된 객체에 한해 서버 정의 조각으로 이동한다. PostgreSQL·사용자 정의 JDBC·SQL Server·Oracle·ClickHouse의 F4 기본 콘솔 파일은 DataGrip Files와 IntelliJ Project의 Scratches and Consoles에 표시된다. 파일을 다시 열거나 이름을 바꾸거나 지울 때 저장된 소스와 파일 경로를 확인하고 이전 실행 연결을 해제한다. 공급자 파일을 다른 DB 실행기로 넘기지 않도록 차단한다. [정의 이동 범위](datagrip-clickhouse-projection-ctrlb-source-159.md) · [콘솔 파일 범위](datagrip-provider-console-files-source-151.md)

DataGrip 공식 신규 흐름 **35개**에는 문서로 뒷받침된 진입·조건·화면·결과와 원본에서 직접 확인해야 할 위치를 나누어 기록했다. IntelliJ 공식 흐름 **124개**는 기존 120개 큰 기능 묶음에 대응했다. 이들은 구현 또는 설치본 수락 건수가 아니다. 0.150 공개 [PR #58](https://github.com/Fenrindale/Rocketbrain/pull/58)의 CI는 **10/10 통과**했다. 0.151 통합 집중 시험 **37/37**, 전체 오프라인 **4,052통과·328건너뜀·실패 0**, [PR #59](https://github.com/Fenrindale/Rocketbrain/pull/59)의 공개 CI **10/10 통과**, 확장 빌드, VSIX **41개 파일**의 내용·CRC, 공개 소스 검사 **5,100개 파일·실패 0**이 통과했다. 216행 집계는 구현 181·부분 17·미구현 6·호스트 제공 12로 유지한다.

| 산출물 | SHA-256 |
| --- | --- |
| `rocketbrain-0.301.0.vsix` | `33df3743f125fc1234cdb1b7cd11e1a20e8e8b14f45008e8c12815e70dc9ca73` |
| `RocketbrainDesktop-0.151.0-win32-x64-setup.exe` | `be5c8b6f5d61ffbf76e6f6e50ff9e440a4200bcca5f94f841543e435d1a86ae0` |
| 설치 파일 내부 Workbench | `0839d8541372a53cc40f4be5c8529696d4a8dfee348bfd951fe6a7af1cd9c9a0` |

영수증은 `D:\Rocketbrain-CodeOSS\packages\qa-01510-source159-20261206\desktop-package-receipt.json`에 있다. VSIX와 설치 파일의 SHA-256, 설치 파일 크기 **219,059,774바이트**를 별도로 계산해 영수증과 대조했다. 소스에서 패키지를 만든 것과 실제 설치본의 Java 엔진·Ctrl+클릭·DB 화면 동작은 다른 검증이다.

등록된 0.59.0 설치본의 Java Ctrl+클릭 보정 코드가 없다는 정적 차이는 확인했다. 모든 클릭이 무반응이라는 보고의 실제 원인은 아직 같은 창에서 확인하지 못했다. [후속 조사](java-ctrl-click-01510-registered-followup.md)에 실행 파일, 유효 마우스 수정 키, Java 엔진, 링크 호버와 선언 요청을 구분하는 절차를 남겼다. 원본·설치본 동일 입력 수락은 P0 화면 **0/322**, 공급자 **0/357**, 선정 키맵 **0/400**, 별도 팝업 **0/14**로 그대로다. 실제 ClickHouse 서버와 새 공급자 연결 화면도 검증되지 않았다. 공개 릴리스는 게시하지 않았다.
