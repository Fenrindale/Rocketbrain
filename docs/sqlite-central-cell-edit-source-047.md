# SQLite 중앙 그리드 셀 편집 소스 후보

기준 화면 흐름은 [DataGrip 2026.3 SQLite 문서](https://www.jetbrains.com/help/datagrip/2026.3/sqlite.html)의 데이터 소스 저장→탐색기 객체 열기→중앙 데이터 편집기다. 공개 동작 설명과 Rocketbrain의 독립 SQLite 셀 편집기를 연결했다. 원본 코드·아이콘·자산은 사용하지 않았다.

저장된 SQLite **테이블**의 중앙 탭에서 지원 가능한 셀을 더블클릭하거나 Enter/F2로 고른다. 현재 스냅샷의 단일 INTEGER 기본 키, 프로필 revision, 파일, 선택 행과 열을 검사한다. 고정 Node 22.23.5 런타임이 없으면 파일 선택을 안내한다. 대체 타입과 값을 입력한 뒤 이전 값·새 값·SQL·스키마·행 지문을 모달에서 승인하면 기존 편집기가 한 셀을 `BEGIN IMMEDIATE` 트랜잭션으로 적용한다. 다른 연결이 행·스키마를 바꾸면 거부한다. 취소 시 파일은 변하지 않는다. 성공 뒤 스냅샷과 같은 중앙 탭의 행을 다시 읽는다. 재조회 실패는 커밋과 별개로 오류를 표시한다.

뷰는 읽기 전용이다. 트리거, 생성 열, 복잡한 키·FK, 지원하지 않는 저장 타입, WAL·네트워크 파일, 다중 셀 초안·행 삽입/삭제는 기존 편집기의 제한을 유지한다. 그리드 안에서 바로 값을 고쳐 제출하는 DataGrip 동작도 아직 아니다. 원본 DataGrip과 Rocketbrain **설치본**의 동일 입력·화면 비교는 Windows 잠금 해제 알림 전이라 수행하지 않았다. 공급자 일곱 관문이나 UI 동등성의 완료 수는 올리지 않는다.

`test/sqlite-central-edit-host.js`는 소유 임시 SQLite 파일의 한 셀 커밋·같은 탭 재조회·외부 변경 후 `STALE` 거부를 확인했다. 브라우저 UI 시험 `test/sqlite-central-edit-ui.test.js`는 더블클릭→검토 콜백→확정 뒤 재조회가 통과했다. 주변 SQLite·PostgreSQL 시험 16건과 통합 번들 빌드도 통과했다. 시험 런타임은 공식 [Node v22.23.5 배포물](https://nodejs.org/dist/v22.23.5/win-x64/node.exe)과 [SHA 목록](https://nodejs.org/dist/v22.23.5/SHASUMS256.txt)의 `win-x64/node.exe` 값 `247e9693d316da9857e44990e5e11709f596f18112251b8026ec6eed80bdf38a`를 대조했다. 바이너리는 Git에 넣지 않았다.
