# Desktop 0.256.0 Editor › General › Console

설정 창에 IntelliJ IDEA의 Editor › General › Console 페이지와 DataGrip의 Editor › General › Output Console 페이지를 원본 자리와 순서대로 넣었다. 두 페이지의 줄은 같고, IntelliJ IDEA에는 목록 아래 Java Stack Trace 묶음이 더 있다. Use soft wraps in console 상자는 쿼리 결과 창의 Output 칸과 Java Run 창 출력의 줄바꿈을 정한다.

## 원본 기록

- `orig-idea/settings-console-t-0255.png`, `.json`, 목록 내용 `orig-idea/settings-console-tables-0255.json`과 `orig-dg/settings-output-console-0252.png`, `.json`.
  - Use soft wraps in console(꺼짐).
  - Console commands history size: 값 300.
  - Override console cycle buffer size (1024 KB)(꺼짐)와 같은 줄의 1024 칸(비활성), KB.
  - Default Encoding: 목록(<System Default: UTF-8>).
  - Fold console lines that contain: 제목이 붙은 목록 칸. 위에 Add, Remove, Edit 도구가 있고 Remove와 Edit은 줄을 고르기 전까지 비활성이다. IntelliJ IDEA 목록에는 자체 실행기 클래스 이름 99줄이 있고, DataGrip 목록은 비어 있어 가운데에 "Fold nothing"을 보인다.
  - Exceptions: 같은 모양의 목록. IntelliJ IDEA는 Groovy 세 줄, DataGrip은 비어 있어 "No exceptions"를 보인다.
  - IntelliJ IDEA만: Java Stack Trace 묶음의 Fold stack trace longer than(켜짐), 같은 줄의 8 칸과 lines.
- 줄 가운데는 제목 띠 아래에서 쟀다. 상자 53.5, 기록 크기 87.5, 버퍼 상자 127.5, Default Encoding 168.5다. 첫 목록 제목은 203 근처, 테두리 칸은 214부터 453까지다. Exceptions 제목은 474 근처, 칸은 485부터 IntelliJ IDEA 712, DataGrip 724까지다. Java Stack Trace 제목은 752.5, 그 상자는 786.5다.
- 관찰 에이전트가 목록 내용을 읽지 못해 `/table`이 Swing 목록도 읽도록 고쳤다(`observer/rb-observe-0255.jar`).

## 바꾼 것

- IntelliJ IDEA 모드 트리에는 Console이 Code Folding 다음에, DataGrip 모드 트리에는 Output Console이 Editor Tabs 다음에 있다. 원본은 그 사이에 Gutter Icons가 있는데 Rocketbrain에는 아직 그 페이지가 없다.
- Use soft wraps in console: `rocketbrain.editor.consoleSoftWraps`(기본 꺼짐).
  - 쿼리 결과 창 Output 칸은 이 값으로 시작한다. Apply하면 열려 있는 칸도 바뀐다. Soft-Wrap 버튼을 누른 상태는 출력이 더 와도 유지되고, Restore Default Layout은 설정값으로 되돌린다.
  - Java Run 창과 Services 창의 출력도 이 값을 따른다. 전에는 항상 줄을 바꿨지만 이제 기본은 원본처럼 한 줄로 두고 가로로 스크롤한다.
- 나머지 줄은 동작이 없어 기록된 값으로 비활성이다. 두 목록은 비어 있고, 빈 목록은 가운데에 Fold nothing과 No exceptions를 보인다.
- 제목이 쌍점으로 끝나는 목록은 쌍점을 한 번만 보인다.

## 시험

- `test/desktop-workbench-console-settings.test.js`: 두 모드의 트리 이름과 줄, 처음 값, 비활성 줄, 두 빈 목록과 도구를 확인한다. 상자를 켰다 끄면 Apply가 꺼지고, 켜서 Apply하면 `rocketbrain.editor.consoleSoftWraps: true`를 쓴다.
- `test/database-output-follow-editor-ui.test.js`: 설정을 켜면 열린 Output 칸이 줄을 바꾸고 Soft-Wrap이 눌린다. Soft-Wrap을 눌러 끈 상태는 출력이 다시 와도 유지되고, Restore Default Layout은 설정값으로 돌린다. 설정을 끄면 다시 한 줄로 보인다.
- `test/java-run-tools.test.js`: Run 창 상태에 설정값이 실리고, 설정을 바꾸면 열린 창에 다시 보낸다. 출력 칸은 기본 한 줄이고 `soft-wrap`일 때만 줄을 바꾼다.
- `test/settings-editor-general-layout.test.js`: 두 모드의 줄 가운데와 두 목록 칸의 위아래가 원본과 1.5px 안이다.
- `test/desktop-settings-catalog.test.js`: 두 모드 트리 순서에 새 페이지가 있다.
- 전체 오프라인 시험: 4,955개 중 4,615 통과, 338 건너뜀, 실패 2개는 이전부터 있던 Project Space 시험이다.

## 남은 차이

- 원본 IntelliJ IDEA 접기 목록의 99줄과 Exceptions의 세 줄은 원본 실행기와 Groovy 클래스 이름이라 넣지 않았다. Rocketbrain 콘솔은 줄을 접지 않는다.
- 기록 크기, 버퍼 크기, 기본 인코딩, 스택 트레이스 접기는 동작하지 않는다. Java Run 출력은 여전히 64KB까지 보관한다.
- Java Run 창 자체는 아직 원본 Run 도구 창과 모양이 다르다.

## 설치본 결과

CI 실행 49053918182(커밋 35e647af)의 산출물을 `_local/candidates-256/qa-install-02560`에 설치했다(설치 파일 SHA-256 f473e713…a15f, 제품 0.256.0, 확장 0.305.115). 프로필 s107에 시험용 Java 엔진 경로만 넣고 확인했다.

- IntelliJ IDEA 모드 트리에서 Console은 Code Folding과 Editor Tabs 사이에 있다. 줄 가운데는 53.5, 87.5, 128.3, 167.3, 첫 목록 제목 202.9, 칸 214.6–453.6, Exceptions 474.1, 칸 485.8–712.8, Java Stack Trace 752.3, 그 상자 786.9다. 두 목록은 가운데에 Fold nothing과 No exceptions를 보인다.
- DataGrip 모드 트리에서 Output Console은 Editor Tabs와 Smart Keys 사이에 있고, 둘째 칸 아래 끝은 724.8이다. 나머지 줄은 IntelliJ IDEA 모드와 같다.
- 한 줄을 길게 찍는 Java main을 실행 표시로 실행하니 Run 창 출력이 한 줄로 남고 가로 스크롤이 생겼다. Use soft wraps in console을 켜고 Apply하자 `"rocketbrain.editor.consoleSoftWraps": true`가 들어가고, 다시 실행하지 않아도 열린 출력이 줄을 바꿨다.
- DataGrip 모드에서 MySQL 시험 서버에 긴 SELECT를 실행하니 Output 칸이 줄을 바꾼 채 열리고 Soft-Wrap 버튼이 눌려 있었다. 상자를 끄고 Apply하면 열린 칸이 한 줄로 돌아가고 버튼이 풀렸다.
- Soft-Wrap 버튼을 눌러 켠 상태는 쿼리를 다시 실행해도 유지되고, Restore Default Layout은 설정값(꺼짐)으로 돌렸다.
