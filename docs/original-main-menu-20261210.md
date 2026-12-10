# 원본 메인 메뉴 전수 기록

2026-12-10에 IntelliJ IDEA 2026.3과 DataGrip 2026.3의 메인 메뉴를 하위 메뉴까지 모두 기록했다. 전수 관찰의 첫 단위다.

## 관찰 방법

두 제품 모두 격리 프로필로 실행했다. 실행 위치는 사용자 화면과 분리된 Windows 데스크톱이라 창이 사용자 화면에 나타나지 않고 포커스도 가져가지 않는다.

입력은 운영체제 입력 대신 IDE 프로세스 안의 AWT 이벤트로 보냈다. 이를 위해 JDK API만 쓰는 관찰용 Java 에이전트를 직접 작성했다. 에이전트는 격리 프로필 전용 vmoptions 파일로만 불러오고, 127.0.0.1에서 다음 기능만 제공한다.

- 창 목록
- 컴포넌트 트리: 글자, 접근성 이름, 단축키, 위치
- 화면 캡처
- 마우스·키 이벤트 전달

에이전트는 실행 중인 화면의 글자와 위치만 읽는다. 원본 코드와 리소스는 읽지 않았다. 설치본 vmoptions에 들어 있던 다른 Java 에이전트는 격리 실행에서 제외했다.

메뉴는 이렇게 순회했다.

1. 햄버거를 눌러 첫 메뉴를 연다.
2. 나머지 메뉴는 머리글 위에 포인터를 올려 바꾼다. 원본에서는 메뉴가 열린 상태로 다른 머리글을 누르면 메뉴가 닫히기 때문이다.
3. 하위 메뉴는 눌러서 열고 3단계까지 기록한다. 일반 동작 항목은 누르지 않았다.

프로세스 안 이벤트는 실제 키보드·마우스 입력과 전달 경로가 다르다. 포커스, IME, 드래그처럼 운영체제 상태에 기대는 동작은 따로 확인해야 한다. 기록 원본(JSON·캡처)과 에이전트는 비공개 조사 자료로 보관한다.

## 결과

| 항목 | IntelliJ IDEA 2026.3 | DataGrip 2026.3 |
| --- | --- | --- |
| 상태 | Maven 표본 프로젝트, 편집기 없음 | default 프로젝트, 편집기 없음 |
| 햄버거 위치 | (67, 20) | (67, 20) |
| 펼친 메뉴 행 | 12개: File, Edit, View, Navigate, Code, Refactor, Build, Run, Tools, VCS, Window, Help | 8개: File, Edit, View, Navigate, Run, VCS, Window, Help |
| 햄버거를 누른 결과 | 메뉴 행이 펼쳐지고 File이 열린다 | 같음 |
| Escape | 열린 메뉴를 닫고 메뉴 행을 햄버거로 접는다 | 같음 |

DataGrip의 File 메뉴는 위에서부터 다음 순서다.

- New, Open, Save As, Recent Projects, Close Project, Rename Project, Attach Directory to Project
- Settings, Data Sources, Plugins, SQL Dialects, SQL Resolution Scopes, Edit dataSources.xml
- File Properties, Local History, Save All, Reload All from Disk, Manage IDE Settings, Export, Print, Power Save Mode, Exit

처음 기록했을 때는 순회 스크립트에 오류가 있었다. 하위 메뉴가 늦게 열리면 앞 하위 메뉴의 항목을 다음 하위 메뉴 이름으로 적었다. 그래서 처음 적은 항목 수(421개, 213개)는 뺐다. 메뉴 행과 각 메뉴의 첫 단계 항목, 위의 File 순서는 이 오류와 상관없다.

스크립트를 고친 뒤 편집기 없는 상태와 편집기에 포커스가 있는 상태를 다시 기록했다. 결과는 [편집기 상태 메뉴 기록](original-editor-menus-20261210.md)에 있다.

## Rocketbrain 0.165.0과 다른 점

r5 설치본의 Database 모드 첫 화면과 비교했다.

- 메뉴 행이 11개다. 같은 상태의 DataGrip에는 Code, Refactor, Tools가 없다.
- File 메뉴에 VS Code 항목이 남아 있다: New Window, Open Workspace from File, Add Folder to Workspace, Save Workspace As, Duplicate Workspace, Auto Save, Revert File, Close Window.
- File 메뉴에 DataGrip 항목이 빠져 있다: Rename Project, Attach Directory to Project, Plugins, SQL Dialects, SQL Resolution Scopes, Edit dataSources.xml, File Properties, Local History, Reload All from Disk, Export, Print, Power Save Mode.
- Escape를 눌러도 메뉴 행이 펼쳐진 채 File에 포커스가 남는다. 다른 곳을 눌러야 햄버거로 돌아온다.
