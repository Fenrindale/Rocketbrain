# Desktop 0.239.0 설정 창 틀: 뒤로, 앞으로, Pin Window, Help, 단추 순서

설정 창의 페이지 오른쪽 위에 원본처럼 뒤로, 앞으로, Pin Window 단추를 두었다. 아래 왼쪽에는 Help 단추가 있고 오른쪽 단추는 원본 순서인 OK, Cancel, Apply다.

## 원본 기록

DataGrip 2026.3과 IntelliJ IDEA 2026.3 설정 창(900×700)을 숨은 데스크톱에서 관찰 에이전트로 보았다.

- 페이지 제목 줄 오른쪽 끝(807, 45)에 Back, Forward, Pin Window 단추가 26×24px로 나란히 있다. 두 제품이 같다.
- 아래 단추 줄 왼쪽 끝(20, 653)에 28×28px 둥근 Help 단추가 있고, 오른쪽은 OK, Cancel, Apply 순서다.
- 페이지를 Database, Appearance & Behavior, Keymap, Advanced Settings 순서로 본 뒤 Back을 누르면 Keymap으로 갔다. 나무에서 바로 위 줄(Backup and Sync)이 아니라 바로 전에 본 페이지다. 다시 누를 때마다 Appearance & Behavior, Database, 설정을 열 때의 페이지로 돌아가고, 더 갈 곳이 없으면 Back이 비활성이 된다.
- Forward는 Back을 누른 뒤에도 매번 비활성이었다. Ctrl+Alt+Right도 페이지를 바꾸지 않았다.
- Ctrl+Alt+Left는 나무에 포커스가 있을 때도, 왼쪽 위 검색 칸에 포커스가 있을 때도 Back과 같았다.
- Pin Window는 눌린 모양으로 열린다. 누르면 눌린 배경이 사라지고 설정 창이 IDE 창에 붙은 창에서 따로 있는 창으로 바뀌었다. 다시 눌러 되돌렸다.

기록: `orig-dg/settings-frame-back-hover-0238.png`, `settings-frame-ctrl-alt-left-0238.png`, `settings-frame-history-back-0238.png`, `settings-frame-unpinned-0238.png`, `settings-frame-repinned-0238.png`, `orig-dg/settings-advanced-0237.json`, `orig-idea/settings-advanced-0237.json`. 관찰 에이전트에 이름으로 단추를 누르는 `/press`를 더했다(`observer/rb-observe-0238.jar`).

## 0.238.0까지

설정 창 페이지 오른쪽 위에는 아무 단추도 없었다. 아래 왼쪽에는 Help 단추가 없었고 오른쪽 단추가 Cancel, Apply, OK 순서였다.

## 바꾼 것

- 페이지 영역 오른쪽 위에 Back, Forward, Pin Window 단추가 있다. 페이지가 스크롤돼도 제자리에 있고, 페이지 제목 줄도 위에 남는다.
- Back은 본 페이지를 순서대로 되짚는다. 돌아간 페이지는 기록에서 빠지므로 다시 Back을 누르면 그 전 페이지로 간다. 갈 곳이 없으면 비활성이다.
- Ctrl+Alt+Left는 설정 창 어디에 포커스가 있든 Back과 같다. Ctrl+Alt+Right는 아무것도 하지 않고, 뒤의 편집기로도 가지 않는다.
- Forward는 원본에서 본 대로 비활성이다.
- Pin Window는 눌린 모양으로 비활성이다. Rocketbrain 설정은 늘 작업 창 안에 열리므로 따로 있는 창으로 바꿀 수 없다.
- 아래 왼쪽에 Help 단추가 비활성으로 있다. 열 도움말이 없다.
- 오른쪽 단추는 OK, Cancel, Apply 순서다.

## 시험

`test/desktop-workbench-settings-frame.test.js`가 단추 위치와 상태, Back이 본 순서로 돌아가는 것, Forward 비활성, Ctrl+Alt+Left와 Ctrl+Alt+Right, 아래 단추 순서를 본다.

## 남은 차이

- 원본 Back, Forward 단추의 풍선 도움말은 숨은 데스크톱에서 보이지 않아 기록하지 못했다. Rocketbrain은 단추 이름을 보인다.
- 원본은 설정 창 제목에 프로젝트 이름이 붙는다(Settings – grid-observe).

## 설치본 결과

GitHub Actions 빌드 48973074783(커밋 28ec6ba2)의 설치본 0.239.0(확장 0.305.98)을 새 프로필로 열어 Database 모드에서 확인했다. 설치 파일 SHA-256은 9972e2b44cb89ffa3166fa3058ebfdefaab887926addad0db6726b2275098f23이다.

- Ctrl+Alt+S로 설정을 열자 페이지 오른쪽 위에 Back, Forward, Pin Window가 있고 셋 다 비활성이었다(Pin Window는 눌린 모양). 아래 왼쪽에 둥근 Help 단추(비활성), 오른쪽에 OK, Cancel, Apply 순서로 있었다.
- Keymap, Scopes를 차례로 누른 뒤 Back을 누르자 Keymap으로 갔다. Ctrl+Alt+Left를 누르자 처음 페이지(Query Execution)로 갔고 Back이 비활성이 됐다. Ctrl+Alt+Right는 아무것도 바꾸지 않았다.
- Cancel로 닫았다.

설치본에서 찾은 문제(다음 판에서 고침):

- 페이지 제목 줄이 스크롤하지 않았는데도 18px 아래로 밀려 페이지 첫 부분(Query Execution의 Execute 목록 위쪽)을 가렸다. 스크롤 영역의 안쪽 여백만큼 붙는 위치가 내려간다.
