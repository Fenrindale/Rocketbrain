# DataGrip TODO 소스 경로

2026-12-05. 근거는 DataGrip 2026.3의 [TODO 설정](https://www.jetbrains.com/help/datagrip/2026.3/settings-todo.html), [패턴 대화창](https://www.jetbrains.com/help/datagrip/2026.3/add-edit-pattern-dialog.html), [필터 대화창](https://www.jetbrains.com/help/datagrip/2026.3/add-edit-filter.html), [TODO 도구창](https://www.jetbrains.com/help/datagrip/2026.3/todo-tool-window.html)과 [TODO 사용 흐름](https://www.jetbrains.com/help/datagrip/2026.3/using-todo.html)이다. 원본 설치본을 새로 조작한 결과는 아니다.

Rocketbrain DataGrip 모드의 `View > Tool Windows > TODO`와 왼쪽 아래 TODO 버튼에서 하단 창을 연다. 창 안의 Project·Current File·Scope Based(프로젝트/첨부 폴더 선택) 탭은 SQL·Java·Kotlin·JavaScript·TypeScript·Markdown·XML 주석의 기본 TODO/FIXME 및 저장된 사용자 패턴을 찾는다. 이름 붙인 필터, 이전/다음, 단일 클릭 이동, F4, 현재 줄 미리보기, 새로고침과 설정 진입이 있다. 설정의 `Editor > TODO`에서는 여러 줄 결합, 패턴 Add/Edit/Remove, 필터 Add/Edit/Remove를 편집하고 Apply 또는 OK에서 저장한다. 자식 대화창 Cancel과 Settings Cancel은 저장하지 않는다.

프로젝트 스캔은 최대 파일 1,500개·파일당 1 MiB·결과 2,000건·디렉터리 2,500개로 제한한다. 선택한 항목으로 이동하기 전에 현재 문서 내용을 다시 확인해 변경된 위치로 잘못 이동하지 않는다. 저장하지 않은 Current File은 열린 문서 내용으로 검사한다. 입력 정규식은 실행 시간이 길어질 수 있는 그룹 반복·역참조 등을 막는 제한된 문법이다.

남은 범위는 명명된 파일 Scopes, 활성 변경 목록 탭, 소스 전체 미리보기와 그룹·확장/축소, Local History 메뉴, 패턴 글꼴·색상·효과 편집, 다양한 언어별 주석 형식이다. `P0` 기존 46화면·322관문 분모는 바꾸지 않는다. 이 후보 4개(설정, 패턴, 필터, 도구창)는 소스 연결을 시작한 상태이며 원본·설치본 동일 입력 수락은 **0/4**다. UI 위치·팝업 흐름·재시작 결과는 잠금 해제 알림 뒤 같은 파일과 프로필로 확인해야 한다.

소스 시험: `test/datagrip-todo-model.test.js` 6건, `test/datagrip-todo-vscode.test.js` 2건, `test/desktop-workbench.test.js` 287건, `test/desktop-extension-profile.test.js` 3건이 통과했다. 확장 빌드도 통과했다. 전체 오프라인 시험과 설치본 입력 검증은 이 커밋에서 수행하지 않았다.
