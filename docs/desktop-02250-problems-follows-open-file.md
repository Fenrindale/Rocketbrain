# Desktop 0.225.0 숨어 있던 Problems가 열린 파일을 따라감

0.225.0에서는 Problems가 숨어 있는 동안 연 파일을, Problems를 다시 열었을 때 File 탭에 바로 보이게 했다. 그리고 큰 workbench 원본 파일(`desktop/workbench/rocketbrainTitlebar.ts`)에서 Project Structure와 Build Artifacts 대화상자를 `desktop/workbench/rocketbrainArtifacts.ts`로 옮겼다.

## 0.223.0까지

0.223.0 설치본에서 Database 모드로 바꾸고 `bad.json`(JSON 오류 3개)을 연 뒤 Problems를 열면, File 탭에는 `File 3`이 보이는데 목록은 비어 있고 `No problems have been detected in the current file.`이 보였다. 다른 편집기 탭을 눌렀다 돌아와야 목록이 맞게 나왔다.

원본 IntelliJ IDEA와 DataGrip의 File 탭은 언제 열어도 지금 열린 파일의 문제를 보인다(`orig-idea/problems-0220.png` 등 0.221.0 기록).

## 원인

Code OSS Problems 보기는 보일 때만 편집기 바뀜을 듣는다. 다시 보일 때는 문제 목록을 새로 읽지만 열린 파일은 다시 읽지 않아, 숨기 전의 파일을 기준으로 File 탭을 거른다.

## 바꾼 것

- Problems 머리글을 붙일 때와 Problems가 다시 보일 때 Code OSS 보기에 지금 열린 파일을 다시 읽히고, File 탭이면 목록을 다시 그린다.
- Project Structure와 Build Artifacts 대화상자 코드는 동작을 바꾸지 않고 `rocketbrainArtifacts.ts`로 옮겼다. workbench 원본 파일은 1,178,798바이트에서 약 1,161,700바이트가 되어 공개 점검의 크기 한도(1,179,648바이트) 안에 여유가 생겼다.

## 시험

- `test/desktop-problems-header.test.js`: 머리글을 붙일 때 열린 파일을 다시 읽고 다시 그린다. 숨었다 다시 보이면 한 번 더 그렇게 한다. 머리글이 떨어지면 듣기를 그만둔다.
- Project Structure와 Build Artifacts는 기존 workbench 시험(`test/desktop-workbench.test.js`)이 옮긴 뒤에도 그대로 통과한다.

## 설치본 결과

빌드 48935123767(커밋 97c97be1)의 설치 파일을 격리 폴더에 깔아 확인했다. 설치 파일 SHA-256은 2faec1905e1b38ac94b74a96813faa08b09b8f0617dd3696e6c879ecaa9d3cfb다. 옮긴 대화상자 코드는 CI 빌드의 형 검사를 통과했다.

- Java 모드에서 Ctrl+Alt+Shift+S를 누르면 Project Structure가 Project, Modules, Libraries, Facets, Artifacts 목록으로 열린다. Artifacts를 누르고 Cancel로 닫았다. 이 폴더는 Java 프로젝트가 아니어서 Java Setup 안내가 나오는 것은 0.224.0과 같다.
- Database 모드로 바꾸고 good.json을 연 뒤 Alt+6, Shift+Esc로 Problems를 숨겼다. 숨은 상태에서 bad.json을 열고 Alt+6을 누르면 File 3 탭 아래에 bad.json과 오류 세 줄(Property expected, Expected comma, Value expected)이 바로 보인다. 빈 목록 안내는 나오지 않는다.
- 같은 창의 Settings > Appearance는 0.224.0과 같은 줄이고, Database 모드에서는 원본 DataGrip처럼 Show tool window bars가 꺼져 있다.
