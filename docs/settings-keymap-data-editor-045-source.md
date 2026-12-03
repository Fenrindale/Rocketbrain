# Settings / Keymap / Data Editor 0.45 소스 후보

기준은 [IntelliJ Settings 원본 입력 기록](idea-settings-cli-observation-20261203.md)과 [P0 화면 재검수 목록](ui-flow-census-043-source-audit-20261203.md)의 `P0-SCREEN-020`이다. 원본 Settings의 왼쪽 트리, Windows Keymap, 동작 검색과 범주, 하단 Cancel·Apply·OK를 확인했다. Keymap 편집 결과와 DataGrip의 Data Editor and Viewer 설정 페이지는 원본 설치본에서 아직 직접 입력하지 않았다. [DataGrip 공식 문서 정리](datagrip-functional-inventory-20261202.md)는 기본 키맵 변경 때 사용자 키맵이 파생되고, 단축키 검색·충돌·복구 상태가 있음을 요구한다.

| 영역 | 이 브랜치에서 소스로 연결한 동작 | 남은 원본 차이 |
| --- | --- | --- |
| Settings > Keymap | 실행 중인 Code OSS 키바인딩 서비스의 등록 동작과 현재 키를 읽고, 원본에서 확인한 범주 순서로 검색한다. 메뉴에 등록된 동작은 표시 이름을 보여 준다. 키 입력으로 추가·변경, 삭제·초기화를 초안에 보관한다. 다른 동작과 같은 키는 충돌을 표시하고 사용자 검토 뒤에만 저장한다. Apply·OK는 Code OSS 키바인딩 편집 서비스로 사용자 `keybindings.json`에 기록한다. Cancel은 초안을 버린다. | 동작의 범주 분류는 명령 ID 기반의 소스 후보이며 원본과 일대일로 확인되지 않았다. 이름 붙인 여러 사용자 키맵의 생성·복제·전환·삭제, 마우스 단축키, 원본 편집 팝업의 정확한 구성, 조건식 편집과 원본/설치본 동일 입력은 미완성이다. 화면의 `Windows (custom shortcuts)`는 현재 프로필의 사용자 키가 있음을 표시하며 별도 선택 가능한 스킴을 뜻하지 않는다. |
| Settings > Database > Data Editor and Viewer | MySQL·MariaDB에서 새 테이블 데이터 탭을 열 때 가져올 행 수를 25·50·100·200·500 중 선택한다. Apply/OK는 사용자/프로젝트 설정에 숫자로 저장하고, 이후 새 테이블과 키셋 브라우저에 적용한다. 기존 열린 탭의 조회 상태는 유지한다. 외부에서 잘못된 설정값이 오면 기본 200으로 돌아간다. | 원본 DataGrip 페이지의 나머지 항목, 다른 DB 공급자, 최대 행 설정과의 정확한 대응, 원본/설치본 입력 비교는 미완성이다. |
| Menus and Toolbars / Advanced Settings | 기존 빈 안내 페이지 상태를 유지한다. | 메뉴 항목·순서·아이콘 편집과 Advanced 조건별 옵션은 구현되지 않았다. |

소스 검사: `node scripts/build.js`와 `node --test test/desktop-workbench.test.js test/grid-browse.test.js` 통과. DOM 시험은 Keymap 초안 Cancel, Apply 뒤 재열기, 충돌 검토, Reset/Change, Data Editor 숫자 설정의 Cancel/Apply/OK를 확인한다. 테이블 호스트 시험은 설정 변경 후 새 조회가 실제로 다른 `pageSize`를 DB 호출에 전달하는지 확인한다. 이 검사는 네이티브 설치본 클릭이나 원본과의 같은 조건 대조가 아니다. Windows 잠금 상태에서 새 Craft Anything 화면 입력을 시도하지 않았다. 기존 기능·작업 흐름·화면·공급자 분모와 설치본 완료 관문 수는 바꾸지 않는다.
