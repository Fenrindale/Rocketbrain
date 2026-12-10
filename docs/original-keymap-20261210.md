# 원본 기본 키맵 전수 기록

2026-12-10에 IntelliJ IDEA 2026.3과 DataGrip 2026.3의 Windows 기본 키맵을 설치본에서 직접 읽었다. 전수 관찰의 두 번째 단위로, 첫 단위는 [메인 메뉴](original-main-menu-20261210.md)다.

## 관찰 방법

메인 메뉴 때와 같은 격리 프로필과 관찰용 에이전트를 썼다. 에이전트에는 키맵을 읽는 기능을 더했다.

- 실행 중인 IDE에서 활성 키맵을 IDE API로 가져온다. 단축키가 하나라도 있는 동작은 모두 기록했다.
- 기록 항목은 동작 ID, 이름, 설명, 단축키다. Settings | Keymap 화면에 나오는 자료와 같다.
- 원본 코드와 키맵 리소스 파일은 열지 않았다.

조건은 이렇다.

- 두 제품 모두 활성 키맵은 Windows 기본값(`$default`)이고, 사용자가 바꾼 키는 없다.
- 번들 플러그인은 설치 상태 그대로다. 그래서 AI Assistant, Emmet, XPath 같은 플러그인의 키도 포함된다.
- 기록 원본(JSON, TSV)은 비공개 조사 자료로 보관한다.

## 결과

| 항목 | IntelliJ IDEA 2026.3 | DataGrip 2026.3 |
| --- | --- | --- |
| 단축키가 있는 동작 | 546개 | 543개 |
| 단축키 전체 | 627개 | 626개 |
| 한 번 누르는 키 조합 | 578개 | 577개 |
| 두 번 이어 누르는 키 (예: Alt+Shift+6, F) | 25개 | 25개 |
| 같은 키 두 번 (예: Shift Shift) | 3개 | 3개 |
| 마우스 | 21개 | 21개 |
| 서로 다른 키 | 393개 | 390개 |

- 두 제품에 함께 있는 동작은 520개다. 그중 518개는 단축키도 같다.
- DataGrip에만 있는 동작은 23개이고 대부분 데이터베이스 동작이다.
  - 도구창: Database Explorer(Alt+1), Database Output(Alt+8)
  - 이동과 콘솔: Go To Database Object(Ctrl+N), Open New Query Console(Ctrl+Shift+Q), Query File(Ctrl+Alt+Shift+Q)
  - DDL과 속성: Generate DDL to Query Console(Ctrl+Alt+Shift+B), Data Source Properties(Ctrl+Alt+Shift+S)
  - 결과 표: NULL(Ctrl+Alt+N), Set DEFAULT(Ctrl+Alt+D), Select Row(Shift+Space)

2026-12-02에는 공식 도움말 요약표에서 고른 400개(IDEA 206개, DataGrip 194개)를 기준으로 썼고, 설치본 전체 키맵의 크기는 모르는 상태였다. 이번 기록으로 설치본 기본 키맵의 전체 크기를 확인했다.

원본에서 눈여겨볼 키는 다음과 같다.

- Shift Shift는 Search Everywhere를 연다.
- Ctrl Ctrl은 에이전트 팔레트(Ask Agent with Context)를 연다. Ctrl+\도 같은 동작이다. Run Anything에는 기본 단축키가 없다.
- Alt+\는 접힌 메인 메뉴를 연다.

## Rocketbrain 0.165.0과 비교

### 비교 방법

Rocketbrain 쪽은 r5 설치본이 실제로 적용한 기본 키 바인딩 표 593개를 읽었다. 처음 실행한 프로필에서 읽었고, 제품이 사용자 키 바인딩 파일을 따로 쓰지 않는 것도 확인했다.

비교 기준은 이렇다.

- 모드는 각 바인딩의 `when` 조건에 있는 workspaceMode로 나눴다.
- 키가 같은지만 비교했다. 같은 키가 Rocketbrain 명령에 닿는다고 같은 동작이라는 뜻은 아니다. 예를 들어 Ctrl Ctrl은 원본에서 에이전트 팔레트지만 Rocketbrain에서는 Run Anything이다.
- 결과 표처럼 웹뷰가 키를 직접 처리하는 패널은 이 표에 나오지 않는다. 그런 키는 눌러 봐야 판단할 수 있다.
- 마우스 단축키 21개는 이번 비교에 넣지 않았다.

### 결과

| 항목 | IntelliJ 모드 | Database 모드 |
| --- | --- | --- |
| 원본의 서로 다른 키 | 393개 | 390개 |
| Rocketbrain 명령에 닿는 키 | 259개 | 250개 |
| 어떤 명령에도 닿지 않는 키 | 134개 | 140개 |
| 원본에 없는 Rocketbrain 키 | 16개 | 15개 |

### 설치본에서 직접 누른 결과

r5 설치본을 Database 모드로 열고, 빈 편집기 영역에서 CDP 키 입력으로 눌렀다.

- Ctrl+Shift+N은 Search Everywhere를 열고, Alt+4는 Files로 포커스를 옮긴다. 이 두 키로 입력이 앱에 들어간다는 것을 먼저 확인했다.
- Alt+1, Ctrl+N, Ctrl+Shift+E, Ctrl+Alt+Y는 아무 반응이 없다.
  - 원본에서 이 키들은 Database Explorer, Go To Database Object, Recent Locations, Reload All from Disk를 연다.
  - Rocketbrain 키 표에서는 네 키 모두 IntelliJ 모드에만 묶여 있다.

### 키 표에 없는 원본 키

다음 키들은 두 모드 모두 Rocketbrain 키 표에 없다.

- Show Collapsed Main Menu(Alt+\)
- Close Active Tab(Ctrl+Shift+F4)
- Context Help(F1), External Documentation(Shift+F1)
- Insert Live Template(Ctrl+J), Paste from History(Ctrl+Shift+Insert)
- Find Usages in File(Ctrl+F7)
- Undo(Alt+Backspace), Redo(Alt+Shift+Backspace)
- 숫자패드 트리 키, Context Menu 키

Database 모드에서만 빠진 키도 있다.

- Query File(Ctrl+Alt+Shift+Q)
- Next/Previous Project Window(Ctrl+Alt+], Ctrl+Alt+[)

결과 표의 키 8개는 웹뷰가 직접 처리할 수 있어서 이 목록에서 뺐다. Open in Value Editor, Select Row, Set DEFAULT, NULL 등이며, 설치본에서 눌러 확인해야 한다.

### 원본에 없는 Rocketbrain 키

모두 Code OSS에서 남은 키다. 지울 후보로 본다.

- 터미널 찾기 옵션: Alt+C, Alt+R, Alt+W
- 빠른 입력 창 이동: Ctrl+Alt+End/PageUp/PageDown, Alt+Escape, Ctrl+Alt+Escape, Ctrl+Shift+Alt+Enter. Database 모드에서는 Ctrl+Alt+Home도 여기에 든다.
- 목록 마지막 항목으로 이동: Alt+End
- Ctrl+NumPad0(확대 초기화), Ctrl+Shift+Alt+PageUp/PageDown(세로 선택)
- 터미널 입력: Alt+Space, IntelliJ 모드의 Ctrl+Alt+G
- 창 닫기: Alt+F4
