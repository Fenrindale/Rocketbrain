# DataGrip Confirm Drop: 0.71 소스 후보

2026-12-04. [공식 DataGrip 2026.3 Confirm Drop](https://www.jetbrains.com/help/datagrip/2026.3/confirm-drop-dialog.html)의 객체 선택→확인창→SQL 검토→취소·콘솔 열기·OK 중 MySQL/MariaDB 테이블·뷰 경로를 소스에 연결했다. 서버 실행 경로는 일회용 MariaDB 11.4.8과 Oracle MySQL 8.4.13에서 각각 통과했다. 현재 원본과 Rocketbrain 설치본의 같은 입력 대조는 없다.

- Database Explorer의 테이블·뷰 `Object Actions > Drop…`와 `Delete`에서 중앙 Confirm Drop을 연다. 연결된 쓰기 가능 데이터 소스와 현재 카탈로그 객체만 허용한다.
- 창은 대상, `Qualify objects with schema names`의 Auto/Never/Always, `IF EXISTS`, 편집 가능한 Preview SQL, `Open query in console`, Cancel, OK를 보여 준다. 현재 MySQL/MariaDB에서 지원하지 않는 `CASCADE`는 제공하지 않는다.
- Cancel과 콘솔 열기는 DROP을 실행하지 않는다. OK는 편집한 문장을 다시 파싱해 선택한 테이블/뷰 한 개만 대상으로 허용한다. 연결·선택·메타데이터를 재검증하고, 서버 `information_schema`의 객체 종류를 확인한 직후 전용 세션에서 실행한다. 결과가 불확실하면 성공으로 표시하지 않는다.
- 소스 범위는 MySQL/MariaDB의 현재 스키마 테이블·뷰에 한정된다. 다른 공급자, 저장 프로시저·스키마·인덱스, 복합 의존성 제안, 원본의 팝업 위치·오류 문구·재시작 결과는 별도 수락이 필요하다.

[SQL 검증](../src/db/confirm-drop.js), [탐색기 동작](../src/db/database-explorer-actions-vscode.js), [연결된 서버 실행](../src/db/mysql.js), [중앙 창](../desktop/workbench/rocketbrainTitlebar.ts)의 집중 시험과 데스크톱 전체 183개 시험은 통과했다. [실제 두 서버 검증](confirm-drop-071-live.md)은 잘못된 대상·객체 종류·선택 변경을 차단하고 뷰·테이블 삭제를 별도 연결에서 확인했다. 원본/설치본 화면 관문은 **0/315**, DB 공급자 관문은 **0/357** 그대로다. 잠금 해제 통보 뒤 Craft Anything CLI로 원본 화면을 기록하고, 설치본에서 취소·콘솔·실행·오류를 비교해야 한다.
