# Desktop 0.325.0 인쇄, 설정 내보내기, 진단 메뉴

File과 Help 메뉴에서 꺼져 있던 행을 Java에서 16개, Database에서 14개 켰다. 파일을 인쇄하고, 설정을 파일로 내보내거나 처음으로 되돌리고, 문제가 생겼을 때 볼 로그와 기록을 모은다.

## 원본 기록

IntelliJ IDEA 2026.3과 DataGrip 2026.3에서 창을 하나씩 열어 크기와 항목, 처음 값을 적고 Esc로 닫았다. 기록은 `_local/qa-0325`, 그림은 `orig-idea/pages-0325`와 `orig-dg/pages-0325`에 있다. 다음은 원본에서 보지 못했다.

- 인쇄한 종이의 모양. Print는 누르지 않았다.
- 설정을 내보내고, 가져오고, 되돌린 다음의 모습
- CPU 기록, 메모리 기록, 로그 모으기를 끝냈을 때의 모습
- 설정을 가져올 때 나오는 창

## 바꾼 것

### File

- **Print…**: 지금 파일, 고른 부분, 폴더 전체 가운데 하나를 인쇄한다. 종이와 방향, 글꼴, 줄 번호, 테두리, 색, 머리글과 바닥글, 여백을 정한다. 쪽 번호는 `$PAGE$`와 `$TOTALPAGES$`로 넣는다.
- **Save File as Template…**: 열린 파일로 새 파일 템플릿을 만든다. 패키지와 클래스 이름은 변수로 바뀐다.
- **New Projects Setup › Run Configuration Templates…**: 앞으로 여는 프로젝트가 쓸 실행 구성의 처음 값을 정한다.
- **Manage IDE Settings › Export Settings…**: 고른 항목을 ZIP 파일로 저장한다. **Import Settings…**는 그 파일이나 JetBrains 제품의 설정 ZIP을 읽어 항목을 고르게 한다. 전체 화면으로 나오던 예전 가져오기 화면은 없앴다.
- **Manage IDE Settings › Restore Default Settings…**: 지금 설정을 백업 폴더로 옮기고 다시 시작한다.

### Help

- **Change Memory Settings**: 쓸 수 있는 메모리를 정한다. Java에서는 Java 엔진, Database에서는 JDBC 프로세스의 값이다.
- **Edit Custom Properties…**: 설정 파일을 편집기 탭으로 연다.
- **Collect Logs and Diagnostic Data**: 로그를 ZIP 하나로 모은다.
- **Start CPU Usage Profiling**, **Capture Memory Snapshot**: 실행 기록을 파일로 남긴다. 기록하는 동안 행 이름이 Stop으로 바뀐다.
- **Diagnostic Tools**: Activity Monitor…, Dump Threads, Debug Log Settings…, Special Files and Folders….

결과 파일은 사용자 데이터의 `snapshots` 폴더에 생기고, 알림의 링크로 연다.

### 함께 고친 것

- Java 화면에서 열린 파일이 없으면 원본처럼 네 가지 동작의 단축키와 파일을 끌어다 놓으라는 안내가 보인다. 지금까지는 VS Code의 그림이 보였다. 단축키는 지금 키맵을 따른다.
- 설정 파일이 떠 있는 창이 아니라 편집기 탭에 열린다. 탭 오른쪽 위에 남아 있던 VS Code의 설정 버튼을 없앴다.
- Notifications 창의 알림에서도 링크를 누를 수 있다.

## 스스로 정한 것

- CPU와 메모리 기록은 확장 기능이 도는 프로세스의 것이다. 메모리 기록에는 그때 메모리에 있던 내용이 모두 들어가고 크기가 100MB쯤 된다.
- 로그를 모은 다음 탐색기를 열지 않고 알림에 링크를 보인다.
- Activity Monitor는 프로세스별 사용량을 2초마다 새로 보인다.
- Memory Settings의 Save and Restart는 창을 다시 읽는다.
- Edit Custom Properties…가 여는 파일은 `settings.json`이다.
- 가져올 항목을 고르는 창은 Export Settings와 같은 모양으로 만들었다. 다시 시작하지 않아도 적용된다.
- 내보낼 파일이 이미 있으면 덮어쓸지 묻는다.
- 기본 템플릿과 같은 이름으로는 템플릿을 저장할 수 없다.

## 원본과 다른 점

- Debug Log Settings에서 `:separate`를 적어도 파일이 나뉘지 않는다.
- Print의 Print as graphics는 꺼져 있다. 머리글에 쓸 수 있는 변수는 `$FILE$`, `$PAGE$`, `$TOTALPAGES$`다.
- Special Files and Folders에 스크래치 폴더 행이 없다.
- 원본 IDEA는 AI 플러그인이 켜져 있으면 빈 편집기에 AI 화면을 보인다. 여기서는 그 플러그인을 껐을 때의 안내를 따랐다.
- DataGrip의 빈 편집기에 있는 테마와 키맵 이름, 동영상 링크가 없다.
- Rename Project…, Generate Javadoc…, Test History, Custom Folding…은 아직 꺼져 있다.

## 시험

- `test/desktop-ide-windows.test.js`: 진단과 설정 창, 인쇄 창, 만들어진 쪽.
- `test/desktop-empty-editor.test.js`: 빈 편집기의 안내와 키맵이 바뀌었을 때.
- `test/own-settings.test.js`, `test/diagnostics.test.js`: 내보낸 파일과 기록 파일.
- `test/run-configuration-store.test.js`, `test/desktop-run-configurations.test.js`: 새 프로젝트가 쓰는 실행 구성의 처음 값.

## 설치본 결과

설치본 확인 전.
