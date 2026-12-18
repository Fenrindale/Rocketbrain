# Desktop 0.341.0 DataGrip Scroll from Editor, Hierarchy and Coverage

DataGrip 모드의 주 메뉴에서 원본은 켜져 있는데 Rocketbrain은 꺼져 있던 세 행을 켰다. Navigate ▸ Scroll from Editor는 Files 도구 창이 닫혀 있어도 그 창을 열고 편집기의 파일을 고른다. View ▸ Tool Windows의 Hierarchy와 Coverage는 Java 모드와 같은 창을 오른쪽에 연다.

## 원본 기록

DataGrip 2026.3 격리본의 관찰용 프로젝트에서 주 메뉴를 마우스만 올려 끝까지 읽었다(누른 행 없음). 켜진 행은 400행 가운데 346행이었다. 그중 Rocketbrain에서 꺼져 있던 행을 골라 하나씩 보았다.

- Navigate ▸ Scroll from Editor: console_18 [second.sqlite]가 앞에 있을 때 실행하니 닫혀 있던 Files 도구 창이 오른쪽에 열리고 Database Consoles ▸ second.sqlite ▸ console_18.sql 줄이 골라졌다.
- View ▸ Tool Windows ▸ Hierarchy: 오른쪽에 Hierarchy 창이 열렸다. 비어 있을 때는 기호에서 Type Hierarchy(Ctrl+H)나 Call Hierarchy(Ctrl+Alt+H)를 쓰라는 안내와 도움말 링크가 있었다. Files 창이 있던 자리를 차지했다.
- View ▸ Tool Windows ▸ Coverage: 오른쪽에서 Hierarchy 아래로 나뉘어 열렸다. 비어 있을 때는 CI에서 모은 보고서를 디스크에서 가져오는 링크 하나가 있었다. 누르지 않았다.
- View ▸ Tool Windows ▸ Database Changes: 아래에 열리고 왼쪽 세로 막대에 Show Diff, Group By, Expand All, Collapse All 단추가 있었다. 가운데는 "No differences"였다. 표 탭에서 셀 하나를 고친 채(제출하지 않음) 다시 보아도 "No differences"였으므로 데이터 편집의 목록은 아니다. 고친 셀은 Revert Selected로 되돌렸다.
- File ▸ Rename Project…: "Rename Project" 창에 "Enter new project name:" 칸과 지금 이름이 골라져 있었다. 칸을 비우면 OK가 꺼졌다. Cancel로 닫았다. 이름을 바꾼 뒤의 모습은 보지 않았다.
- Navigate ▸ Show Diagram…: 표 탭(big)이 앞에 있을 때 실행하니 그 표 하나의 다이어그램 탭이 열렸다.
- IntelliJ IDEA 2026.3의 TypeScript 파일에서도 Language Services 칸은 보이지 않았다.

## 바뀐 것

| 자리 | 동작 |
| --- | --- |
| Navigate ▸ Scroll from Editor (DataGrip) | 편집기의 파일이 Files 창에 있으면(프로젝트 파일, 스크래치, 데이터베이스 콘솔) 켜진다. Files 창이 닫혀 있으면 열고 그 줄을 고른다. 이전에는 Files 창이 열려 있을 때만 켜졌다 |
| View ▸ Tool Windows ▸ Hierarchy (DataGrip) | Java 모드의 Hierarchy 창을 오른쪽에 연다. 비어 있을 때의 안내도 같다 |
| View ▸ Tool Windows ▸ Coverage (DataGrip) | Java 모드의 Coverage 창을 오른쪽에 연다. 디스크의 보고서를 여는 링크가 있다 |
| DataGrip 머리의 More Tool Windows 목록 | Hierarchy와 Coverage 줄이 켜졌다 |
| DataGrip Switcher | 도구 창 목록에 Coverage가 C 키로 나온다(원본의 목록 순서대로) |

## 원본과 다른 점

- Rocketbrain의 오른쪽 자리는 한 번에 창 하나만 보이므로 Coverage를 열면 Hierarchy가 가려진다. 원본은 위아래로 나눈다.
- Hierarchy 창은 SQL 기호의 계층을 아직 보여 주지 않는다. Java 파일의 계층만 채운다.
- Database Changes, Rename Project…, Edit dataSources.xml, DDL Data Source, Show Diagram…은 아직 꺼져 있다. Database Changes에 무엇이 쌓이는지는 원본에서 확인하지 못했다.

## 시험

- `test/datagrip-files-vscode.test.js`: Files 창이 닫혀 있을 때도 콘솔 줄을 고른다.
- `test/desktop-workbench-more-tool-windows.test.js`: DataGrip 목록의 Hierarchy와 Coverage가 켜져 있고 Database Changes는 꺼져 있다.
- `test/desktop-workbench-switcher.test.js`: DataGrip Switcher의 도구 창 목록.
- `test/desktop-extension-profile.test.js`: Hierarchy와 Coverage 창이 두 모드에서 보인다.

## 설치본 결과

설치본 확인 전.
