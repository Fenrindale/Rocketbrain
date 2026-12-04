# Desktop 0.80.0 소스 상태

2026-12-04. 내장 확장 버전은 **0.231.0**이다. 이 문서는 현재 소스의 변경과 시험 범위를 기록한다. [0.80 격리 설치 후보](desktop-0800-package-candidate-20261204.md)의 파일·버전·해시는 확인했다. 공개 Release는 여전히 0.42.0이고, 등록된 시작 메뉴 설치본은 0.59.0이다. 0.80.0의 원본·설치본 동일 입력 대조는 아직 하지 않았다.

| 범위 | 이번 소스 결과 | 남은 판정 |
| --- | --- | --- |
| Java 정의 이동 | 같은 물리 파일을 두 편집기 URI로 연 뒤 정의 요청이 다른 별칭의 문서를 사용하던 결함을 수정했다. 입력→정의 provider→JDT 준비→LSP 경로도 0.59·0.79 설치 파일과 정적으로 대조했다. | 사용자가 보고한 모든 Ctrl+클릭 실패 원인은 미확정이다. 등록 0.59와 새 후보에서 실제 Ctrl+호버·클릭·Ctrl+B·뒤로 가기를 비교해야 한다. [수정](java-source-index-alias-080-source.md) · [입력 경로](java-ctrl-click-input-audit-080.md) |
| Enterprise 프로젝트 가져오기 | Clone된 Maven 프로젝트의 JDT Java 소스 루트가 0개인데 프로젝트 행만 보이는 경우 완료로 처리하던 경로를 검토 필요 상태로 고쳤다. Clone 출처 표기도 유지한다. 기존 비공개 대형 Gradle 사본의 헤드리스 JDT 실행은 Java 파일 4,994개, Gradle 프로젝트 15개, 소스 루트 44개, 메서드 정의 응답 한 건을 관찰했다. 같은 사본의 0.80 가져오기 연속 시험은 루트 0개 관찰에서 `review-required`, 실제 JDT 루트 관찰 뒤 `observed-after-timeout`·`partial`을 반환했으며 Gradle 설정 요청은 재실행하지 않았다. 임시 사본은 제거하고 원본은 보존했다. | 전체 모델의 의존성·동기화·실행 성공과 설치본 Clone→신뢰→가져오기 화면 입력은 확인되지 않았다. |
| Project 헤더 | 직접 관찰된 상위 Options 중 Behavior·Appearance·Sort By를 기존 Group Tabs·View Mode·Move to 앞에 연결했다. | 원본 하위 메뉴의 계층·위치, 다른 상위 항목, 설치본 저장·취소·재시작 배치는 미대조다. [범위](project-header-options-080-source.md) |
| DataGrip 소스 행 | 활성 데이터 소스 행 클릭에서 스키마 선택을 떼고 별도 인라인 아이콘을 연결했다. 비활성 행의 Connect는 유지한다. | `N of M` 숫자 자체는 별도 클릭 대상이 아니며 원본 팝업의 위치·입력과 설치본 표시는 미검증이다. [범위](datagrip-source-inline-schema-080-source.md) |

제한된 소스 시험은 Maven 가져오기 관련 66건, Java 정의 이동 6건과 합성 JDT 정의 1건, Project·Workbench 244건, Database Explorer·데스크톱 프로필 25건, 비공개 대형 프로젝트 헤드리스 JDT 연속 시험 1건을 통과했다. 서로 겹치는 시험 묶음이므로 합계로 기능 수나 동등성 비율을 계산하지 않는다. 전체 오프라인 시험 `node scripts/test-offline.js`는 654개 파일의 **3,625건 중 3,310건 통과·315건 조건부 건너뜀·실패 0건**이었다. 공개 PR의 코드·패키지 기록 커밋 `aab207ea`에서 CI 10개 작업 모두 통과했고, [Windows 오프라인 시험·VSIX 작업](https://github.com/Fenrindale/Rocketbrain/actions/runs/47340627160)도 포함된다. VSIX·설치 파일·격리 설치의 파일 해시는 확인했다. Craft Anything CLI 0.6.1의 clean-room 채널은 확인했지만 Windows 잠금 해제 통지가 없어 원본 화면·설치본에 입력하지 않았다.

기능표 216개 중 `구현` 198개는 각 행에 적힌 제한 범위의 상태다. 추가 작업 흐름은 184개이며 화면 연결·직접 소스 근거가 불확실한 것은 155개다. 원본과 설치본의 동일 조건 수락은 P0 화면 **0/322**, DB 공급자 연결 **0/357**이다. 다음 검증 순서는 Java Ctrl+클릭, Enterprise Clone→모델 가져오기, Project/View 배치, Data Sources and Drivers, SQL 콘솔→그리드다.
