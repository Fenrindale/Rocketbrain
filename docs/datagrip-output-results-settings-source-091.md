# DataGrip Output and Results 설정: 소스 범위

DataGrip 2026.3의 [Output and Results](https://www.jetbrains.com/help/datagrip/2026.3/output-and-results.html)에는 Output 2항목, Results 5항목, Services 2항목이 있다. 공식 문서는 `Database > Query Execution > Output and Results`의 **Show timestamp for query output**을 기본 꺼짐으로 설명한다. [Database Output 도구창 설명](https://www.jetbrains.com/help/datagrip/2026.3/database-output-tool-window.html)은 실제 하단 Output 로그가 이 설정을 받는다고 명시한다. 저장된 [9항목 추출 원장](datagrip-ui-reference-controls-20261203.json)은 공식 HTML 기반 요구사항이며 원본 프로그램 설정창을 직접 클릭한 증거는 아니다.

Rocketbrain Desktop의 Database 모드 Settings에서 같은 경로의 새 페이지를 만들었다. 타임스탬프 체크박스는 설정 초안으로만 바뀌며 Cancel은 버리고 Apply/OK는 사용자 또는 현재 프로젝트 설정에 저장한다. 기본값은 꺼짐이다. 결과창은 설정 변경 이벤트를 받아 기존 Output 로그의 시각을 즉시 숨기거나 표시하고, 새 창에서 저장된 값을 다시 읽는다. 타임스탬프는 SQL 실행 시작 시각의 로컬 날짜와 시간이다. 실행 로그 자체는 최대 60건인 기존 보존 범위를 유지한다.

소스 검사는 Settings 경로, Cancel, Apply, 재열기와 실제 생성된 결과 웹뷰에서 기본 숨김 → 켜짐 → 다시 숨김을 확인한다. Craft Anything CLI 0.6.1은 확인했지만 Windows 잠금 해제 통보 전 원본 DataGrip과 Rocketbrain 설치본에 새 입력을 넣지 않았다. 화면 배치·클릭 결과의 동일 조건 판정은 없다.

나머지 8항목은 이 페이지에 작동하지 않는 가짜 제어로 추가하지 않았다. 특히 **Show results in**의 Editor/Services/Database Output 전환은 세 위치의 실제 결과 렌더러와 세션 선택이 연결되어야 한다. **Open tool window after query execution**은 일반 SQL, 스크립트, 프로시저, 테이블 조회의 선제 열림 호출을 함께 조정해야 하며, **Move focus**는 Window 보기 모드가 있어야 의미가 있다. DBMS_OUTPUT, 선택 파일만 활성화, 결과 제목 마커, Services의 두 옵션도 별도 구현과 원본 설치본 관찰이 남는다.
