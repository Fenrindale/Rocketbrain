# Database Explorer Delete의 선택 노드별 경로

2026-12-06. [DataGrip 2026.3 Database Explorer](https://www.jetbrains.com/help/datagrip/database-explorer.html)는 선택한 데이터 소스에 `Delete`를 누르면 **Remove Data Source**, 테이블·뷰에는 **Drop**을 표시한다. 이 기록은 공식 문서와 Rocketbrain 소스 대조이며 설치본 입력 관찰은 아니다.

Rocketbrain에는 테이블·뷰용 `Delete` → `rocketbrain.db.explorer.drop` 경로와 데이터 소스의 문맥 메뉴 **Remove Data Source**가 이미 있었다. 데이터 소스를 선택한 채 `Delete`를 누르는 키 경로가 빠져 있었다. `package.json`에 Database 모드·Database Explorer 포커스·데이터 소스 선택 조건의 `Delete` 바인딩을 추가하고, 인수 없이 호출된 `removeSource`가 현재 선택한 정확한 노드를 확인하도록 연결했다. 연결된 소스와 연결 해제된 저장 소스에 모두 적용한다. 테이블·뷰의 기존 Drop 키와는 선택 조건을 분리했다.

선택이 현재 저장 소스가 아니면 기존 노드 검사에서 거부한다. 선택이 맞으면 기존 `rocketbrain.connections.remove`로 전달되며, 이 명령은 제거 전에 모달 확인을 받고 저장된 비밀번호 삭제와 활성 연결 해제를 알린다. 확인 취소 시 `manager.remove`를 호출하지 않는 기존 경로를 유지한다.

`node --test test/database-explorer-context.test.js` **32/32 통과**. 테스트는 명령 등록 후 인수 없는 호출, 연결 해제된 소스, 테이블을 선택한 잘못된 호출, Drop 키와 다른 활성 조건을 확인했다. 실제 IntelliJ·DataGrip·Rocketbrain 화면의 메뉴 위치, 확인창 구성, 취소·재시작 결과는 아직 같은 입력으로 대조하지 않았다. `P0-SCREEN-014` 쌍 수락은 증가시키지 않는다.
