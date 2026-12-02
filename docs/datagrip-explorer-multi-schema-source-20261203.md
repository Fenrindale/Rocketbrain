# Database Explorer 다중 스키마·노드 동작 대조 (2026-12-03)

기준: [DataGrip 2026.3 Database Explorer](https://www.jetbrains.com/help/datagrip/database-explorer.html)의 **Show more schemas**, **View Options**, **Toolbar**, **Context menu**. 원본의 N of M 선택은 데이터 소스 이름 옆에 있고, 선택한 스키마를 인트로스펙션해 같은 트리에 표시한다.

## 이번 소스 구현

- 활성 MySQL/MariaDB 데이터 소스 아래에 `Manage Shown Schemas` 행과 `N of M shown` 설명을 둔다. 클릭하면 기존 다중 선택 Catalog 팝업으로 연결된다. 선택 상태는 기존 Catalog의 연결별 workspace 저장소를 사용한다. 이 행은 원본의 이름 옆 인라인 버튼과 위치가 다르다.
- 기존 활성 스키마의 전체 테이블·뷰·열 트리는 유지한다. 함께 선택한 다른 스키마는 같은 데이터 소스 아래에 나타나고, 계정에 보이는 객체 종류별 폴더와 페이지로 펼칠 수 있다. 목록은 기존 Catalog의 계정 가시성 검사와 객체 조회를 사용한다. 선택을 해제하거나 연결이 바뀐 오래된 노드는 더 펼쳐지지 않는다.
- 다른 스키마의 객체는 DDL 열기, 스키마·객체의 완전 수식 이름 복사, 목록 새로고침만 연결했다. 실행 전에 선택 스키마, 활성 연결, epoch, 저장된 프로필 revision을 확인한다. 활성 스키마의 변경·그리드 동작을 다른 스키마에 잘못 적용하지 않는다.
- 연결된 저장 데이터 소스의 `Manage Shown Schemas` 액션은 다중 선택으로 이동한다. 연결이 끊긴 저장 데이터 소스는 기존 단일 데이터베이스 연결 선택 흐름을 사용한다.

## 남은 차이

- 원본의 **All Namespaces**는 선택하지 않은 스키마도 회색 노드로 보이게 한다. 현재 트리는 선택한 스키마만 보여 준다.
- 원본의 **Data Sources and Drivers > Schemas** 탭과 Explorer의 N of M은 같은 선택 상태를 편집한다. 현재 Rocketbrain의 Properties 화면에는 그 동등한 편집 흐름이 없다.
- 다른 스키마 노드의 그리드 편집, 객체 생성·수정·삭제, 다이어그램과 SQL Generator는 현재 활성 스키마 단일 모델로 안전하게 실행할 수 없어 노출하지 않았다. 객체의 열·인덱스 하위 트리도 아직 없다.
- 공식 Context menu의 Copy Data Source, Move to Folder, Set Color, Quick Documentation, Compare Structure With, Run Function/Procedure, Introspection Level 등은 이 코드 변경에 포함되지 않았다. 기존 기능이 일부 있더라도 해당 노드 위치와 흐름의 동등성을 검증하지 않았다.
- `src/database-workbench.js`와 `src/extension.js`에서 Catalog를 같은 Explorer 트리와 액션에 연결했다. `package.json`에는 다른 스키마·객체의 새로고침, 참조 복사, 객체 DDL 메뉴를 놓았다. 객체 더블클릭도 연결·스키마 상태를 다시 확인하는 Explorer 명령을 지난다. 이 연결은 소스 테스트만 통과했고 설치본에서 해당 위치의 클릭은 아직 검증하지 못했다.

## 검증

`node --test --test-reporter=spec test/database-explorer-context.test.js test/database-explorer-new-object.test.js`: 16개 통과. 선택한 두 스키마의 동일 트리 표시, N of M, 객체 종류와 페이지, DDL·참조·새로고침 경로, 선택 해제·연결 변경 후 오래된 노드 거부를 검사했다. `node --check`는 두 Explorer 소스에 통과했다. Craft Anything 0.6.1 CLI를 clean-room 모드로 조회했으며 현재 active target은 없다. IntelliJ/DataGrip 설치본의 실제 클릭과 MySQL/MariaDB 서버 실행은 이 변경에서 검증하지 않았다.
