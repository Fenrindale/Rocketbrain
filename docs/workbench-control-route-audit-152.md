# Workbench Java·DB 버튼 연결 조사

최초 조사 기준 소스는 `b5eae1f557dcd80ad30227cc67ff160d1528e12b`이다. [재현 시험](../test/workbench-control-registration.test.js)은 현재 데스크톱 Workbench의 명령 대상, 도구창 버튼, 확장 view provider를 기본 `package.json` 등록과 실행 명령 등록 신호에 대조한다. `VCS Operations > Push`는 별도의 [버튼 클릭 시험](../test/desktop-workbench.test.js)에서 Java·DB 모드 모두 명령 실행까지 확인한다.

| 경로 | 수정 전 소스 | 이번 변경 | 설치본 |
| --- | --- | --- | --- |
| VCS Operations > Push | 미등록 `rocketbrain.editor.pushChanges` 명령을 호출 | 기존 Git 제공자의 `git.push` 명령으로 연결하고 버튼 클릭→명령 실행을 시험 | 미검증 |
| Java Run·Services 도구창 | 기본 확장 `contributes.views` 등록 누락. 독립 앱 포장 단계는 별도로 두 화면을 주입했음 | 기본 등록표를 독립 앱 프로필과 일치시키고 중복 view ID 검사 | 미검증 |
| DB Agent Sessions | Rocketbrain 고유 화면과 명령이 별도 포장 단계에서 추가됐음 | 사용자 요청에 따라 화면·명령·설정·단축키와 시작 등록 제거 | 미검증 |

명령 등록 시험은 `contributes.commands`만 보지 않고 Workbench 내부 `registerCommand`, 확장 코드의 등록 함수, 동적으로 만든 Java Workbench·Bookmarks 명령을 함께 대조한다. view 시험은 `contributes.views`와 `viewsContainers`, `registerWebviewViewProvider`·`createTreeView` 연결을 본다. 원본 IntelliJ·DataGrip의 화면 위치·동작과 설치본 실행 결과는 이 소스 조사로 승인하지 않는다.

[IntelliJ 124개 원장](idea-124-source-coverage-152.json)은 개별 조사 근거가 없던 기본 `missing`을 `not-reviewed`로 고쳤다. 현재 분류는 소스 범위 구현 1, 부분 24, 개별 검색 근거가 있는 직접 경로 미확립 3, 미조사 96이다. `IDEA-OFFICIAL-GAP-118`의 메뉴·도구막대 편집은 실제 추가·삭제·이동·복원·아이콘 변경 시험을 반영했다.
