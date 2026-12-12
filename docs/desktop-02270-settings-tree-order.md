# Desktop 0.227.0 Settings 트리 순서와 System Settings 고침

0.227.0에서는 Settings 대화상자 왼쪽 트리의 순서를 IntelliJ IDEA와 DataGrip 원본에 맞췄다. 그리고 0.226.0 설치본에서 찾은 System Settings의 차이 세 가지를 고쳤다.

## 원본 기록

원본 Settings 트리의 모든 줄을 위에서부터 펼쳐 가며 읽었다(`tools/settings-tree-walk.sh`, 결과 `orig-idea/settings-tree-0226.json` 160줄, `orig-dg/settings-tree-0226.json` 137줄).

- IntelliJ IDEA: Appearance & Behavior, Keymap, Editor, Plugins, Version Control, Build, Execution, Deployment, Languages & Frameworks, AI, Tools, Backup and Sync, Advanced Settings 순서다. Appearance & Behavior 안은 Appearance, Accessibility, Menus and Toolbars, System Settings(아래 Updates 등), File Colors, Scopes, Notifications, Data Editor and Viewer, Quick Lists, Required Plugins, Trusted Locations, Path Variables, Presentation Assistant 순서다. Editor 안은 General(아래 Appearance, Code Folding, Editor Tabs, Smart Keys 등), Code Editing, Font, Color Scheme, Code Style, Inspections, …, File Types, …, Inlay Hints, …, TODO 순서다.
- DataGrip: Database(Query Execution 아래 Output and Results, User Parameters, 이어서 Data Editor and Viewer 등)가 맨 위이고, Appearance & Behavior, Keymap, Editor, Plugins, Version Control, Languages, AI, Tools, Backup and Sync, Advanced Settings 순서다. Build, Execution, Deployment와 Languages & Frameworks > Java는 없다.

## 0.226.0까지

Rocketbrain은 페이지를 만든 순서대로 보였다. Java 모드에서 Quick Lists가 System Settings보다 위였고, Keymap과 Plugins가 아래쪽에 있었다. Database 모드에서는 Database 묶음이 Version Control 뒤에 있었고, DataGrip에 없는 Languages & Frameworks > Java와 Build, Execution, Deployment(Maven, Gradle) 페이지가 보였다.

## 바꾼 것

- 원본 두 트리의 줄 순서를 그대로 적어 두고(`settingsTreeOrder`), 대화상자를 열 때 보일 페이지를 그 순서로 정렬한다.
- 원본에 없는 Rocketbrain 페이지는 원본에 있는 가장 가까운 묶음의 마지막 줄 뒤에 둔다. 예를 들어 Database 모드의 Execute 페이지들은 Query Execution 아래 줄들 뒤에, SQL Formatting은 Database 묶음 끝에 온다. 원본에 그 묶음이 없으면 맨 끝에 둔다.
- Languages & Frameworks > Java와 Build Tools(Maven, Importing, Runner, Gradle) 페이지는 Java 모드에서만 보인다.

## System Settings 고침

- Confirm before exiting the IDE: Code OSS 데스크톱의 기본값이 `never`라 꺼져 보였다. 기본값을 `keyboardOnly`로 두어 원본처럼 켜진 채 열린다. 키보드로 창을 닫을 때(Alt+F4) 묻고, Close All Projects가 다른 프로젝트 창을 닫을 때와 업데이트 재시작은 묻지 않는다.
- 이름 뒤 콜론: "When closing a tool window with a running process:"와 "Sync external changes:"는 콜론이 하나이고, Open project in은 원본처럼 콜론이 없다.
- Sync external changes 아래 두 줄이 묶음 안에서 한 단계 더 들여 써진다.

## 시험

- `test/desktop-settings-catalog.test.js`: 두 모드의 페이지 순서 전체, 원본에 없는 페이지를 가까운 묶음 끝에 두는 규칙.
- `test/desktop-extension-profile.test.js`: `window.confirmBeforeClose` 기본값 `keyboardOnly`.
- `test/desktop-workbench-settings-form.test.js`: System Settings의 콜론과 들여쓰기 CSS 규칙. 대화상자 트리의 묶음과 맨 위 줄 순서가 Java 모드는 Appearance & Behavior, Keymap, Editor, Plugins, Version Control, Build, Execution, Deployment, Advanced Settings, Database이고, Database 모드는 Database, Appearance & Behavior, Keymap, Editor, Plugins, Version Control, Advanced Settings다.

## 남은 차이

- Rocketbrain 트리는 묶음 제목 아래 페이지를 늘어놓는 목록이다. 원본처럼 묶음을 접고 펼치는 트리가 아니고, 원본의 많은 줄(Accessibility, Font, Inspections 등)이 없다.
- Java 모드의 Database 페이지(Query Execution, Data Editor and Viewer, SQL Formatting)는 기록한 IntelliJ IDEA 트리에 없어 맨 끝에 있다.

## 설치본 결과

빌드 48939523173(커밋 d48eef9f)의 설치 파일을 격리 폴더에 깔아 확인했다. 설치 파일 SHA-256은 ce22dd1341029e175efe327f8a081e741ceadc47e07044f26e79e3a7743140a0다.

- Java 모드 Settings 트리: Appearance & Behavior(Appearance, Menus and Toolbars, System Settings, Updates, Quick Lists), Keymap, Editor(General, Appearance, Editor Tabs, Code Style, File Types), Plugins, Version Control(Directory Mappings, Git, GitHub), Build, Execution, Deployment(Maven, Importing, Runner, Gradle), Languages & Frameworks(Java), Advanced Settings, Database(Query Execution, Data Editor and Viewer, SQL Formatting) 순서다.
- Database 모드 Settings 트리: Database(Query Execution, Output and Results, Execute 세 쪽, Data Editor and Viewer, SQL Formatting), Appearance & Behavior(Appearance, Menus and Toolbars, Quick Actions Popup Toolbar, System Settings, Updates, File Colors, Scopes, Notifications, Quick Lists), Keymap, Editor(General, Appearance, Code Folding, Editor Tabs, Smart Keys, Code Style, Inlay Hints, TODO), Plugins, Version Control(Directory Mappings, Git), Advanced Settings 순서다. Java와 Build Tools 페이지는 없다.
- System Settings: "When closing a tool window with a running process:"와 "Sync external changes:"의 콜론이 하나이고 "Open project in"에는 콜론이 없다. Sync external changes 아래 두 줄의 체크 상자가 한 단계 들여 써졌다.
- Confirm before exiting the IDE는 여전히 꺼져 있다. 로그에 "Cannot register configuration defaults for 'window.confirmBeforeClose'. Only defaults for machine-overridable, window, resource and language overridable scoped settings are supported."가 남았다. 확장은 application 범위 설정의 기본값을 바꿀 수 없다. 0.229.0에서 workbench가 기본값을 정하도록 고친다.
