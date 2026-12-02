# DataGrip 로컬 필터 소스 단계 (2026-12-02)

[DataGrip 2026.3 Filter data](https://www.jetbrains.com/help/datagrip/2026.3/tables-filter.html)는 데이터 편집기 도구막대에서 로컬 필터를 켜고, 열 헤더의 필터 아이콘에서 적재된 값이나 텍스트로 행을 가리는 흐름을 설명한다. 로컬 필터는 서버에 새 질의를 보내지 않으며, 끄고 켜도 조건을 기억한다. [Explore data](https://www.jetbrains.com/help/datagrip/2026.3/explore-data-in-data-editor.html)는 서버측 필터가 데이터베이스 객체 데이터에만 적용되고 일반 SQL 결과에는 적용되지 않는다고 구분한다.

Rocketbrain 결과 그리드는 현재 도구막대의 **Enable Local Filter**, 열별 필터 팝업의 적재 값 선택·텍스트 포함 조건, 열별/전체 해제, 여러 열의 조건 결합, 로컬 표시 행수, 토글 시 조건 유지를 제공한다. SQL 결과와 테이블 데이터 모두에서 로컬 필터를 쓸 수 있고, 이 경로는 `browseTable` 요청을 보내지 않는다. 테이블의 초안 편집 중에는 새 조건 입력을 막고 초안이 있는 행을 계속 표시한다. 필터된 행도 DOM 행 순서에 남겨 기존 편집 행 ID와 서버측 셀 `Filter by` 값의 대응을 보존한다.

`node --test test/results.test.js`의 36개 테스트가 통과했다. 새로운 Webview 테스트는 SQL 결과에 새 질의가 전송되지 않는지, 값·텍스트 조건과 토글·해제, 초안 행 보존을 확인한다. 원본 DataGrip과 Rocketbrain 설치본의 실제 클릭은 Windows 잠금 때문에 검증하지 못했다. 원본의 Find Action을 통한 **Clear Local Filter For All Columns**, 로컬 필터 조건의 재시작 보존, 로컬 필터가 선택 복사·내보내기에 미치는 동작은 아직 직접 대조하지 않았다.
