# DataGrip 셀 SQL 표현식: 0.77 소스 범위

2026-12-04. 원본 설치본의 셀 메뉴 클릭 결과는 아직 관찰하지 못했다. [DataGrip 2026.3 공식 Cells 문서](https://www.jetbrains.com/help/datagrip/2026.3/cells.html)는 셀 우클릭 `Edit as SQL Expression`·`Set SQL Expression`, Value Editor 우상단의 SQL Expression Mode, `Convert to Literal`, 같은 타입 여러 셀에 적용, 제출 시 `UPDATE`·`INSERT`에서 서버 평가를 명시한다. 다음 범위는 이 공식 문서와 기존 Rocketbrain 편집 경로에 근거한 소스 구현이다.

MySQL·MariaDB 중앙 테이블 그리드에 세 메뉴 동작과 `Open in Value Editor`를 연결했다. Value Editor에는 SQL Expression Mode 토글을 놓았다. Shift+클릭으로 같은 타입 셀 범위를 선택해 표현식 메뉴 항목을 함께 적용한다. 표현식은 값과 다른 `{kind:'expression',text}` 초안으로 남고 셀에 `ƒx` 표식을 보인다. 일반 값으로 되돌리면 다시 타입 검증을 거친다. 초기 읽기 전용 세션에서 단일 셀의 메뉴 선택은 기존 명시적 편집 활성화·행 재검증을 거쳐 초안을 만든다. 여러 셀은 먼저 편집을 활성화해야 한다.

검토 단계는 표현식 원문을 보여 주고, 실제 적용은 열 이름·행 식별자만 카탈로그에서 가져온 `UPDATE`·`INSERT`의 값 위치에 표현식을 넣는다. 나머지 값과 행 키는 계속 바인딩한다. 단일 표현식은 최대 8 KiB·괄호 32단계이며, 두 MySQL 문자열 이스케이프 모드 모두에서 따옴표와 괄호가 닫히고 세미콜론·주석·바인딩 표식이 표현식 바깥에 없을 때만 허용한다. 이것은 임의 SQL 함수나 서브쿼리의 부작용을 판정하는 장치가 아니다. 검토·명시적 제출·트랜잭션과 서버 충돌 검사는 기존 경로를 유지한다. 저장한 검토를 복구할 때도 표현식 종류와 원문을 보존하고 다시 검증한다.

집중 단위·헤드리스 UI 시험 **14/14**가 통과했다. 별도 소유 임시 서버에서 MySQL **8.4.13**과 MariaDB **11.4.8** 각각 표현식 UPDATE·INSERT, `DEFAULT`, JSON 함수, 저장한 검토의 재연결과 서버 평가가 **1/1씩** 통과했다. 첫 MySQL 시험 두 번은 시험 코드의 호출 메서드명 및 JSON 반환형 가정 오류였고 이를 고쳐 재실행했다. 원본과 Rocketbrain 설치본의 같은 셀 클릭·팝업·초점·다중 선택 수락은 **미검증**이다. 서버별 제공 표현식 전체 목록, 모든 SQL 모드와 Quick Actions Popup Toolbar도 아직 동등 구현으로 판정하지 않는다.
