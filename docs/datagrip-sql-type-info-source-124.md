# SQL Type Info 입력 경로

[DataGrip 2026.3 Code reference information](https://www.jetbrains.com/help/datagrip/2026.3/viewing-reference-information.html)은 SQL 표현식의 `Ctrl+Shift+P`와 Find Action의 `Type Info`를 안내한다. Rocketbrain의 DataGrip 모드에서 신뢰된 SQL 편집기만 이 키를 받는다. 명령은 현재 커서의 타입을 요청하고 편집기 위치의 Hover 팝업을 연다.

타입은 기존 정적 SQL 모델에서 이미 확인한 열 참조, 숫자·문자열·불리언 리터럴, 일부 SELECT 함수의 결과에 한정한다. 열은 관찰된 카탈로그의 DB 타입과 nullable 정보를 사용한다. 알 수 없는 식이나 앞선 SQL 문장으로 분석 문맥이 달라진 경우에는 타입을 추측하지 않고 사용 불가를 표시한다. 문서 버전 또는 카탈로그 세대가 바뀌면 준비된 팝업 내용을 버린다. Type Info를 위해 쿼리를 실행하지 않는다.

원본 DataGrip의 팝업 크기·내용·취소 입력·초점 이동과 Rocketbrain 설치본의 실제 키 입력은 Windows 잠금 해제 통보 후 같은 SQL에서 대조해야 한다. 현재 소스 구현은 `DG-SCREEN-111-SQL-CODE-INFO`의 Type Info 하위 입력을 추가한 상태이며, 원본·설치본 동일 입력 수락은 아니다.

검사: `node --test test/sql-type-info.test.js test/sql-vscode.test.js test/desktop-keyboard-defaults.test.js`.
