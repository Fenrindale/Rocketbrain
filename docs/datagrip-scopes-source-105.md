# DataGrip Scopes 소스 경로

2026-12-05. 근거는 DataGrip 2026.3 공식 [Scopes and file colors](https://www.jetbrains.com/help/datagrip/2026.3/configuring-scopes-and-file-colors.html), [Scope language syntax reference](https://www.jetbrains.com/help/datagrip/2026.3/scope-language-syntax-reference.html), [TODO tool window](https://www.jetbrains.com/help/datagrip/2026.3/todo-tool-window.html)이다. 원본 설치본이나 Rocketbrain 설치본에 새 입력을 보내지 않았다.

DataGrip 모드의 `Settings > Appearance & Behavior > Scopes`에서 로컬 이름 붙인 Scope를 추가·이름 변경·패턴 수정·삭제한다. Add Scope의 이름 창과 Settings의 Cancel은 저장하지 않고, Apply/OK는 프로젝트별 `workspaceState`에 저장한다. 저장은 revision이 일치할 때 한 번에 반영한다. `TODO > Scope Based`에서 저장된 Scope를 선택하면 프로젝트·첨부 디렉터리의 파일을 패턴으로 제한해 주석을 검사한다. 선택은 프로젝트별로 저장한다. 저장된 Scope를 삭제하면 TODO는 기존 루트 선택으로 돌아간다.

지원하는 패턴은 `file:*.sql`, 정확한 파일 경로, `file:folder/*`, `file:folder//*`, `file://*`, `||`와 `&&!` 제외의 제한된 조합이다. 경로 이탈과 절대 경로는 거부한다. 사용자 정의 Scope는 최대 32개, 패턴은 최대 512자다. 공유 VCS Scope, `file[project]:` 한정자, 다른 Scope 참조, 괄호식, 원본의 파일 트리 Include/Exclude 버튼은 이 변경에 없다. [File Colors](datagrip-file-colors-source-105.md)는 통합된 Scope 판정 명령을 사용한다. TODO는 최대 2,500개 디렉터리와 50,000개 파일 경로를 살피며, 명명 Scope에 일치하는 파일 최대 1,500개에서 결과 최대 2,000건을 읽는다. 상한에 걸리면 결과 창에 제한 상태를 표시한다.

저장 요청은 revision별로 직렬화해 두 Settings 창이 같은 이전 revision을 동시에 적용할 수 없게 한다. 숨겨 둔 TODO 도구창을 버튼이나 View 메뉴에서 다시 열 때에도 저장된 Scope를 다시 읽고 결과를 갱신한다.

다른 도구창은 `rocketbrain.db.fileScopesState`에서 revision과 목록을 읽고 `rocketbrain.db.fileScopeMatches`에 scope ID·상대 경로·해당 revision을 전달해 포함 여부를 얻을 수 있다. 저장된 목록이 바뀌면 옛 revision으로 계산하지 않는다.

소스 검사는 `test/datagrip-scopes.test.js`, `test/datagrip-todo-vscode.test.js`, `test/desktop-workbench.test.js`와 확장 빌드로 확인했다. 이 검사는 원본·설치본의 위치·흐름·키·재시작 동등성 판정이 아니다.
