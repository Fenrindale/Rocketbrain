# Desktop 0.435.0: 트리에서 Numpad *

Project 창, Database Explorer 같은 도구 창 트리에서 Numpad *(Fully Expand Tree Node)가 포커스된 줄을 열고, 그 밑에서 이미 읽어 둔 줄도 모두 연다. 전에는 Numpad +와 Numpad -만 있었고 Numpad *는 아무 일도 하지 않았다.

## 원본에서 본 것

2026-12-20에 보았다.

- IntelliJ IDEA 2026.3과 DataGrip 2026.3 키맵 기록에 FullyExpandTreeNode(Fully Expand Tree Node, Numpad *)가 있다.
- IntelliJ IDEA의 격리 프로젝트 ps-observe Project 창에서 닫힌 test 폴더를 고르고 Numpad *를 누르자, test와 그 밑 demo 패키지가 한 번에 열려 테스트 클래스들이 보였다.
- DataGrip의 격리 프로젝트 grid-observe Database Explorer에서 닫힌 observe.sqlite ▸ Server Objects를 고르고 Numpad *를 누르자, Server Objects만 열리고 그 밑 collations, modules, routines 폴더는 닫힌 채였다. 같은 줄에서 한 번 더 누르자 그 폴더들이 열렸다.

## 바뀐 것

- desktop/workbench/rocketbrainTitlebar.ts: 포커스된 트리의 포커스된 줄을 열고, 그 줄이 이미 자식 줄을 읽어 둔 경우에만 자식 줄로 내려가며 같은 일을 하는 명령을 둔다. 트리가 아닌 목록, 잎 줄, 포커스가 없을 때는 아무 일도 하지 않는다.
- desktop/keyboard-defaults.cjs: Numpad *가 도구 창 트리에서 그 명령을 부른다. Numpad +, Numpad -와 같은 조건이다.

## 원본과 다른 점과 내가 정한 것

- 이번 누름으로 처음 읽은 줄은 닫아 둔다. DataGrip이 Server Objects에서 그렇게 했다. IntelliJ IDEA의 test 폴더는 전에 열어 본 폴더라 자식 줄을 이미 읽어 둔 상태였다. 한 번도 열지 않은 폴더에서 원본이 한 번에 끝까지 여는지는 보지 않았다. 우리 Project 창에서는 한 번도 열지 않은 폴더가 한 번에 한 단계씩 열린다.
- 편집기 안의 Numpad *는 바꾸지 않았다.

## 시험

- test/desktop-tree-expand-fully.test.js: 읽어 둔 줄은 끝까지 열리고, 처음 읽은 줄은 닫힌 채 남았다가 다음 누름에 열리는 것. 잎 줄, 포커스 없음, 트리가 아닌 목록에서는 아무 일도 없는 것.
- test/desktop-keyboard-defaults.test.js: Numpad *가 도구 창 트리 조건으로 그 명령에 닿는 것.

## 0.434.0 설치본에서 고친 것

- 0.434.0 설치본의 DataGrip 모드에서 cte.sql에 Ctrl+Alt+.을 눌러도 안내가 뜨지 않았다. 키는 Custom Folding 명령에 닿았지만, 그 명령을 감싼 곳이 IntelliJ IDEA 모드가 아니면 XML 창 명령들과 함께 아무것도 하지 않고 돌아갔다. desktop/workbench/rocketbrainMarkupConnect.ts에서 Custom Folding만은 두 모드에서 모두 돌게 했다. 같은 설치본의 IntelliJ IDEA 모드에서는 안내와 영역 목록이 둘 다 떴다.
- test/desktop-markup-windows.test.js: Database 모드에서도 안내가 뜨는 것을 본다.

## 설치본 결과

설치본 확인 전.
