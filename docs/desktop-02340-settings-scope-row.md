# Desktop 0.234.0 Settings의 "Settings for" 줄 제거, 로컬 필터 기본값

0.234.0에서는 Settings 대화상자 페이지 맨 위에 있던 "Settings for" 줄을 없앴고, Data Editor and Viewer의 Enable local filter by default 기본값을 DataGrip 원본처럼 켬으로 바꿨다.

## 원본 기록

IntelliJ IDEA와 DataGrip 2026.3의 Settings 페이지에는 페이지 맨 위에 설정 범위를 고르는 줄이 없다. 지금까지 기록한 페이지(Appearance, Editor > General 아래 페이지들, Data Editor and Viewer, Query Execution 등)의 원본 화면 어디에도 없다. Settings for New Projects 대화상자도 제목만 있고 그런 줄이 없다.

DataGrip 원본의 Data Editor and Viewer에서 Enable local filter by default는 켜져 있다(`orig-dg/settings-data-editor-p1-0230.png`). 원본 설정 폴더의 `dataViewsSettings.xml`에는 저장된 값이 없어, 켜진 상태가 기본값이다.

## 0.233.0까지

애플리케이션 설정이 아닌 줄이 하나라도 있는 페이지는 맨 위에 "Settings for [This application | Current project]"를 보였다. Current project를 고르면 그 페이지의 값을 작업 공간 설정에 썼다. Settings for New Projects 대화상자에는 "Settings for New projects" 글이 있었다. Enable local filter by default 기본값은 꺼짐이었다.

## 바꾼 것

- "Settings for" 줄이 어느 페이지에도 없다. Settings 대화상자는 원본처럼 애플리케이션 설정을 쓴다.
- 작업 공간 설정 파일에 같은 설정이 있으면 이전처럼 그 줄 아래에 "Current project overrides this setting."이 보인다. 그 값은 바꾸지 않는다.
- Settings for New Projects 대화상자에서 "Settings for New projects" 글이 빠졌다. 제목이 그 뜻을 갖는다.
- Enable local filter by default 기본값이 켬이다. 결과 그리드는 처음부터 로컬 필터 단추가 눌린 상태로 열린다.

## 시험

- `test/desktop-workbench.test.js`: General 페이지에 Settings scope가 없고 Soft wrap이 애플리케이션 설정에 쓰인다. Editor Tabs의 Tab limit이 작업 공간 값이 있을 때 안내를 보이고 애플리케이션 설정에 쓰며 작업 공간 값은 그대로다. 새 프로젝트 설정 대화상자에 "New projects" 글이 없다.
- `test/data-editor-viewer-settings.test.js`, `test/table-compact-toolbar.test.js`: 로컬 필터가 처음부터 켜져 있고 단추를 누르면 꺼진다. 잘못된 설정값이면 켬으로 돌아간다.

## 남은 차이

- 원본의 일부 페이지는 프로젝트 설정을 따로 갖는다(Code Style의 Scheme: Project 등). 그런 페이지는 아직 원본처럼 만들지 않았다.

## 설치본 결과

빌드 48953642127(커밋 a917533e)의 설치 파일을 격리 폴더에 깔아 Database 모드에서 확인했다. 설치 파일 SHA-256은 2c29ab8aae51a519a7d0645f634eda64a017d03fb3253d4e22eb3e45aaa45011이다.

- Query Execution, Data Editor and Viewer, Editor Tabs, General 페이지에 Settings for 줄과 그 글자가 없다.
- 새 프로필의 Data Editor and Viewer에서 Enable local filter by default가 켜져 있다.
- Demo SQLite를 만들고 콘솔에서 Ctrl+Enter로 actor 표를 조회하자 결과 표의 Table Result Local Filter 단추가 눌린 상태(aria-pressed true)로 열렸고 "3 of 3 loaded rows shown locally" 줄이 보였다.
