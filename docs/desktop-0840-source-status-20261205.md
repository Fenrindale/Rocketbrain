# Desktop 0.84.0 소스 후보 상태

2026-12-05. 확장 후보는 0.235.0이다. 이 문서는 통합된 소스와 저장된 원본 관찰을 대조한 결과다. 0.84 설치 파일 생성, 실제 앱 입력, 원본 제품과 같은 조건의 수락은 별도 관문이다.

| 영역 | 이번에 확인한 변경 | 아직 확인하지 못한 결과 |
| --- | --- | --- |
| Java 프로젝트 가져오기 | 완전하게 검토된 Maven·Gradle 다중 모듈에서 JDT가 필수 모듈 일부만 보거나 선택한 빌드 모델과 다른 성격으로 보고하면 가져오기를 `review-required`로 보류한다. 기존 pending 상태는 빌드를 다시 실행하지 않고 재확인한다. | Enterprise 로그인·복제부터 첫 모델 선택, 모든 모듈 로드, 사용자 프로젝트 Ctrl+클릭까지 설치본 연속 입력. 오프라인 대형 Enterprise Gradle fixture의 플러그인 해소도 미완료. |
| IntelliJ Java 키 | 공식 `Ctrl+Alt+C`를 기존 Extract Constant 명령에 연결했다. 편집 가능한 Java 선택 영역·IntelliJ 모드·신뢰된 작업공간에서만 활성화한다. | 실제 설치본 키 입력과 원본의 추출 팝업·적용·취소 비교. 선택 400쌍 밖의 키라 400쌍 실측 수치를 올리지 않는다. |
| DataGrip 탐색기 | Database Explorer 헤더의 중복 `+` 등록을 제거하고 기존 `New` 한 개를 유지했다. 빈 트리의 Data Source 진입은 소스 시험에 남아 있다. PostgreSQL 새 연결의 표시 이름은 저장된 원본 화면의 `postgres@localhost`로 맞췄다. | 같은 위치의 실제 버튼 클릭, 공급자 선택 팝업, Test·Apply·재열기. 실제 Host/URL은 안전하게 숫자 루프백 `127.0.0.1`을 유지하고, 원본 화면의 `localhost`와 다르다. |

통합 집중 소스 시험은 Java 가져오기·키맵·탐색기·대화창 합계 **162/162 통과**했다. 이는 UI의 실제 입력이나 Enterprise 서버의 인증 성공을 뜻하지 않는다. [Project/View·Explorer 정적 대조](ui-static-coverage-audit-084.md)는 Project Options 상위 5개 누락, Data Sources 별도 창과 현재 overlay 차이, Cloud/Demo 비활성을 분리해 기록한다. [키맵 drift](keymap-source-drift-084.md)는 과거 400행 원장의 현재 명령명 차이 9행을 표시한다. [Method Hierarchy](method-hierarchy-085-boundary.md)는 기능·도구창이 없으므로 단축키를 유사 동작에 붙이지 않았다.

[기능표](feature-status.json)의 216행 중 기존 제한 범위 표시는 구현 197·부분 7·호스트 재사용 12다. **제품 동등성 비율이 아니다.** 선택 화면 계약의 원본–설치본 같은 조건 수락은 **0/322**, DB 공급자 관문은 **0/357**, 선택 키맵 입력 쌍은 **0/400**이다. 저장된 Craft Anything CLI 증거는 기존 화면을 재조회한 것이며, Windows 잠금 해제 통지 전 원본이나 Rocketbrain에 새 입력을 넣지 않았다.
