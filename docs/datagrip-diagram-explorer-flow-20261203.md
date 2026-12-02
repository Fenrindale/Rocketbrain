# DataGrip Diagram Explorer 흐름 대조 (2026-12-03)

공식 기준: [DataGrip 2026.3 Database Explorer](https://www.jetbrains.com/help/datagrip/database-explorer.html)의 `Diagrams | Show Diagram` (`Ctrl+Alt+Shift+U`)과 `Diagrams | Show Diagram Popup` (`Ctrl+Alt+U`), [Database diagrams](https://www.jetbrains.com/help/datagrip/creating-diagrams.html)의 데이터 소스·스키마·테이블 범위, 다이어그램 편집 및 내보내기 설명.

## 이번 소스 변경

- Explorer의 저장 데이터 소스·활성 스키마에서 열면 현재 연결의 계정에 보이는 데이터베이스 전체 범위를 사용한다. 테이블·뷰·열 노드에서 열면 해당 테이블 또는 뷰와 한 단계의 연결 객체로 범위를 좁힌다. 오래된 연결 epoch, 다른 프로필, 바뀐 테이블 정의와 다른 스키마 객체는 거부한다.
- 같은 범위를 이미 열린 편집기 다이어그램에서 다시 열면 기존 탭과 현재 Webview 위치를 유지한다. 닫은 뒤 다시 열면 해당 연결·표시 엔티티 범위에 명시적으로 저장한 좌표를 workspace 저장소에서 복원한다.
- 별도 `rocketbrain.schema.diagramPopup` 명령은 읽기 전용 시각 미리보기를 오른쪽 임시 Webview 패널에 연다. 저장·변경 컨트롤은 잠기며 `Esc`는 미리보기만 닫는다. 기존 편집기 다이어그램은 그대로 남는다.

## 원본과 다른 점

- Code OSS WebviewPanel은 열려 있는 동안 편집기 탭을 만들므로 DataGrip의 떠 있는 팝업과 위치·포커스 흐름이 같지 않다. 현재 편집기 다이어그램은 다른 범위를 열 때 같은 탭의 내용을 교체하며, DataGrip의 범위별 별도 편집기 탭 동작과 다르다.
- 테이블 범위는 현재 스키마의 직접 연결 객체로 제한된다. 다중 선택·드래그로 엔티티 추가·다른 스키마를 넘는 전체 그래프는 구현되지 않았다. 64개 엔티티, 1,400개 열, 256개 관계 제한을 넘으면 범위를 더 좁혀야 한다.
- 저장된 좌표는 `Save Layout`을 누른 뒤에만 다시 열린다. DataGrip의 UML 파일 저장, 다양한 레이아웃·방향·그래프 분석 메뉴, 다이어그램 내 요소 추가 및 인쇄 흐름과 동등하지 않다. PNG와 Rocketbrain 전용 JSON 레이아웃 내보내기는 이미 별도 기능이다.
- Explorer의 **Diagrams** 하위 메뉴에 `Show Diagram`과 `Show Diagram Popup`을 배치했다. Explorer에 포커스가 있을 때 `Ctrl+Alt+Shift+U`와 `Ctrl+Alt+U`가 현재 선택 노드를 전달한다. 다른 연결이나 오래된 노드는 실행 전에 거부한다.

## 검증 근거

`node --test --test-reporter=spec test/database-explorer-context.test.js test/schema-erd.test.js test/schema-erd-ui.test.js`: 소스/Chromium 24개 통과. 대상 테이블 범위, 같은 탭 재사용, 명시 저장 좌표의 닫기·재열기 복원, 분리된 임시 미리보기, 미리보기의 잠긴 변경 버튼·Esc 메시지, Explorer 하위 메뉴와 키 바인딩 및 오래된 객체 거부를 검사했다. 설치된 Rocketbrain/DataGrip에서 실제 메뉴·단축키를 누르는 대조와 서버 접속은 이 변경에서 수행하지 않았다.
