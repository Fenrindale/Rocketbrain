# DataGrip Appearance·Editor Tabs 행별 요구 후보

2026-12-05. 저장된 [DataGrip 2026.3 공식 UI Reference 라벨 목록](datagrip-ui-reference-controls-20261203.json)에서 Appearance 27행과 Editor Tabs 17행을 [행별 원장](datagrip-appearance-tabs-control-requirements-20261205.json)으로 분리했다. 각 행의 안정 ID는 DG-AP-001..027과 DG-ET-001..017이며, 공식 페이지 URL·HTML SHA-256·표와 행 위치·섹션·라벨·현재 설정 폼의 대응 후보·원본/설치본 관찰 상태를 보존한다.

현재 소스의 Settings > Appearance & Behavior > Appearance에는 세 필드가 있다. 공식 라벨과 같은 Compact mode, Main menu, Show tool window bars를 **대응 후보 3개**로 기록했다. Settings > Editor > General > Editor Tabs에는 여섯 필드가 있고, 공식 라벨과 같은 Tab placement, Show tabs in, Show pinned tabs in a separate row, Show file icon, Enable preview tab을 **대응 후보 5개**로 기록했다. 소스의 When one row does not fit 필드는 이 공식 표에 같은 라벨의 행이 없어 별도로 남겼다. 나머지 **36행은 해당 두 Settings 폼에 연결된 필드를 찾지 못했다**는 범위 제한 판정이며, 앱 전체 기능 부재의 증거는 아니다.

Tab placement 대응은 [공식 Editor Tabs 문서](https://www.jetbrains.com/help/datagrip/2026.3/settings-editor-tabs.html)와 [Editor basics 문서](https://www.jetbrains.com/help/datagrip/2026.3/using-code-editor.html)에 명시된 `Window > Editor Tabs > Configure Editor Tabs…`와 탭 우클릭의 설정 진입을 소스에 연결한 것이다. Top/None은 Code OSS `workbench.editor.showTabs`의 multiple/none 값으로 연결했다. [Code OSS 설명](https://code.visualstudio.com/updates/v1_84)에 따르면 none은 탭 제목 줄을 숨긴다. 아래·왼쪽·오른쪽 배치는 현재 연결되지 않았다. 고정 Code OSS 소스에서 None은 편집기 열기 정책을 바꾸지 않으며, 미리보기 파일은 이전 미리보기를 교체하지만 고정·수정 중 문서는 그룹에 남는다. Rocketbrain SQL 콘솔·테이블 편집기도 고정으로 열리므로 원본의 새 파일 열림과 기존 편집기 보존·교체 경계는 아직 대조하지 않았다. 메뉴 진입·Cancel·설정 저장·재열기는 소스 시험에서만 확인했으며 원본과 Rocketbrain 설치본의 실제 화면 입력은 잠금 해제 통보 뒤 비교한다.

공식 표의 첫 열 라벨만 수집된 상태다. 각 행이 실제 조작 가능한 컨트롤인지, 기본값·조건·입력·취소·오류·결과·재시작 동작이 무엇인지는 행별 원본 입력으로 확인하지 않았다. 기존 Craft Anything CLI 기록에 일부 Appearance 메뉴의 위치·결과가 있더라도 이 44행의 원본·Rocketbrain **같은 입력 수락**으로 세지 않는다. 일곱 후보 관문씩 **0/308 수락**이고 기존 P0 화면 **322관문에 더하지 않는다**. 앞서 분리한 [Data Editor and Viewer 34행](datagrip-data-editor-viewer-control-requirements-20261205.md)의 238후보 관문도 같은 규칙이다.

잠금 해제 알림 뒤 Craft Anything CLI로 원본 설정 화면의 위치, 행별 실제 컨트롤과 활성 조건, Apply/Cancel/OK, 오류·성공 결과, 재시작 보존을 관찰한다. 같은 조건을 격리 Rocketbrain 설치본에서 재생한 뒤 대응 후보를 검증하거나 수정한다. 과거 [UI Reference 소스 감사](datagrip-ui-reference-source-gap-20261203.md)의 화면 부재 판정은 0.40 소스 시점이므로 현행 0.99 소스 판단으로 재사용하지 않았다.

원장 검사는 node scripts/check-appearance-tabs-control-ledger-099.mjs로 실행한다. 공식 표 행과 현행 Settings 폼의 필드·라벨이 달라지면 검사가 실패해 대응을 다시 검토하게 한다.
