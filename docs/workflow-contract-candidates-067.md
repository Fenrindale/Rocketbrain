# 남은 작업 흐름의 관찰 계약 후보

2026-12-04. [작업 흐름 181개 연결표](workflow-screen-traceability-050.md)에서 화면 계약이나 직접 소스 근거가 없는 159개를 대상으로 한다. [첫 18개 후보](workflow-screen-candidates-052.md)에 이어 [IntelliJ 앞쪽 59개](workflow-contract-candidates-067-idea-a.json)·[IntelliJ 뒤쪽 46개](workflow-contract-candidates-067-idea-b.json)·[DataGrip 36개](workflow-contract-candidates-067-datagrip.json)의 나머지 141개를 63개 계열의 관찰 질문으로 세분화한다.

| 제품 | 작업 흐름 | 새 화면 후보 계열 | 기존 화면 확장 후보 | 화면 외 계약 |
| --- | ---: | ---: | ---: | ---: |
| IntelliJ IDEA | 105 | 41 | 10 | 2 |
| DataGrip | 36 | 9 | 0 | 1 |
| 합계 | 141 | 50 | 10 | 3 |

각 계열의 JSON은 진입점, 활성 조건, 화면·팝업, 입력·취소, 오류, 성공, 재시작·저장의 일곱 관문과 **각 작업 흐름의 분기 사례**를 기록한다. URL은 [기존 작업 흐름 원장](workflow-screen-traceability-050.json)에 담긴 JetBrains 공식 문서로 한정했다. `relatedScreenIds`는 조사할 주변 화면이며 이미 같은 동작을 구현했다는 판정이 아니다. CLI 계열 세 개에는 화면 완료를 요구하지 않고 인자·입출력·오류·재실행을 확인한다.

이 원장은 **원본에서 확인할 질문**이다. 잠금 해제 알림 전에는 원본 앱과 Rocketbrain 설치본에 입력하지 않았다. 선택 화면 45개·315관문과 공급자 51계열·357관문의 동일 조건 설치본 검증 수는 각각 **0/315**, **0/357** 그대로다. 후보를 만든 사실만으로 작업 흐름을 완료 처리하지 않는다.

181개 작업 흐름은 현재 등록된 분모다. 원본 제품 전체의 모든 기능을 빠짐없이 담았다는 근거는 아직 없으며, 실제 메뉴·팝업 탐색 중 새 흐름을 발견하면 원장과 분모를 함께 늘려야 한다. `IDEA-FAMILY-048`의 설정 백업은 기본값 복원 과정의 자동 백업과 설정 가져오기로 좁혀 기록했다. DataGrip의 DB 개체 코드 생성과 Java POJO 스크립트는 진입점이 달라 별도 사례로 비교한다.

잠금 해제 뒤에는 Craft Anything CLI의 클린룸 채널로 원본에서 각 진입·분기·취소·오류·재시작을 기록하고, 동일한 fixture와 창 상태에서 Rocketbrain 설치본을 입력한다. 우선순위는 사용자가 보고한 Java Ctrl+클릭 전면 실패와 GitHub Enterprise 가져오기, 첫 실행·프로젝트 가져오기, DataGrip 연결·SQL 결과 그리드다. 관찰 결과에 따라 후보 계열을 분할·수정한 뒤 정식 화면 계약과 구현 작업으로 전환한다.

교차 검사는 `node --test test/workflow-contract-candidates-067.test.js`로 실행한다. 63계열·141개 ID의 누락/중복, 공식 URL 계보, 일곱 관문, 각 흐름 사례, 설치본 완료 수가 늘지 않았는지 확인한다.
