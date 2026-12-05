# DataGrip 결과 SQL 팝업 소스 대조

2026-12-06. [DataGrip 2026.3 Data editor and viewer](https://www.jetbrains.com/help/datagrip/2026.3/data-editor-and-viewer.html)의 Toolbar controls에서 `SQL`은 결과를 만든 쿼리를 팝업에 표시하고 재실행·복사·소스 위치 이동을 제공한다. 기존 Rocketbrain 쿼리 결과에는 툴바와 분리된 행에 `Show Result SQL` 버튼만 있었고, 클릭하면 그리드 위에 SQL이 펼쳐졌다. 팝업과 세 동작은 없었다. 테이블 데이터의 별도 SQL 표시는 기존 동작이다.

이번 소스 변경은 쿼리 결과 툴바에 `SQL` 버튼을 두고 팝업의 재실행·복사·소스 이동, Escape·바깥 클릭·결과 전환 닫기를 연결했다. 재실행은 원본 콘솔의 현재 세션과 SQL 텍스트를 확인하고 정확한 문장을 선택해 기존 Run Query 명령으로 보낸다. 현재 결과 보관 상한인 4,000자를 넘는 쿼리는 팝업에 단축 표시하며 복사·재실행을 막는다. 이 한계와 [일곱 관문 계약](datagrip-result-sql-popup-contract-134.json)은 원장 통합 시 별도로 보존해야 한다.

`node --test test/results.test.js test/table-compact-toolbar.test.js` **51/51 통과**, `node scripts/build.js` 통과, `git diff --check` 통과. 시험은 로컬 헤드리스 브라우저와 호스트 모형에서 팝업, 복사, 재실행 메시지, 정확한 문장·세션 확인, 테이블 툴바 회귀를 다뤘다. Craft Anything CLI는 `--version` 읽기만 수행했다. Windows 잠금 해제 통지를 받지 않았으므로 원본 DataGrip과 Rocketbrain 설치본의 입력 수락은 **0/7**이다.
