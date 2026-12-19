# Desktop 0.393.0: Project Structure의 Sources 탭과 모듈 파일

IntelliJ IDEA 모듈 파일(.iml)만 있는 모듈에서 Project Structure의 Sources 탭이 원본처럼 그 파일이 정한 루트를 종류별로 보인다. Excluded Folders에는 모듈 파일이 이름으로 제외한 폴더만 두고, 루트 줄의 단추 도움말은 원본의 글을 쓴다.

## 원본에서 본 것

IntelliJ IDEA 2026.3의 격리 프로젝트 ps-observe에서 Project 창의 src를 고르고 F4를 눌러 Project Structure를 열었다. 읽기만 하고 Cancel로 닫았다.

- 오른쪽 목록은 Source Folders(src), Test Source Folders(test), Resource Folders(resources), Excluded Folders(build) 순이었다. resources는 모듈 파일에만 리소스 루트로 적힌 폴더다.
- 모듈은 컴파일 출력을 밖에 두도록(exclude-output) 되어 있어 Project 창에서 out이 제외 폴더로 보이지만, Excluded Folders에는 out이 없었다. 가운데 폴더 트리에서도 out은 보통 폴더 아이콘이었다.
- 단추 도움말: 콘텐츠 루트 줄의 ×는 "Remove content entry", 루트 줄의 연필은 "Edit properties", ×는 소스 루트에서 "Unmark Source", 테스트 루트에서 "Unmark Tests", 리소스 루트에서 "Unmark Resource"였다. 제외 폴더 줄에는 연필 없이 "Remove" ×만 있었다.

## 바뀐 것

- src/java/iml-layout.js: 모듈 파일의 레이아웃이 이름으로 제외한 폴더(excluded)와 밖에 두는 출력 폴더(outputs)를 따로 돌려준다. 모듈에는 moduleExcluded와 moduleOutputs로 붙는다.
- src/java/folder-roles.js: Project 창과 Mark Directory As는 전처럼 둘 다 제외 폴더로 본다. Project Structure에 넘길 때는 출력 폴더를 빼고 넘긴다.
- src/java/project-structure-vscode.js: Java 엔진이 모르는 모듈 파일의 루트(리소스, 테스트 리소스, 엔진에 없는 소스와 테스트 루트)도 Sources 탭에 넘긴다.
- desktop/workbench/rocketbrainProjectStructure.ts: 루트 줄 단추의 도움말을 원본의 글로 바꿨다.
- 모듈 파일이 있는 모듈은 Project Structure에서 그 파일 이름(확장자를 뺀 것)으로 불린다. 0.390.0 설치본에서 _local/qa-0388/ps의 모듈(ps-tests.iml)이 폴더 이름 ps로 나왔다.

## 원본과 다른 점과 내가 정한 것

- 원본의 ps-observe는 모듈 파일 이름과 폴더 이름이 같아서 둘 중 무엇을 쓰는지 화면으로는 가릴 수 없었다. IntelliJ IDEA는 modules.xml에 모듈 파일을 적고 모듈을 그 파일로 부르므로 파일 이름을 쓴다. 0.392.0의 Build Module '<모듈>'도 같은 이름을 쓴다.
- 테스트 리소스 루트 줄의 × 도움말은 원본에서 보지 못했다. 다른 줄과 같은 짜임으로 "Unmark Test Resource"라고 두었다.
- 리소스와 테스트 리소스 루트의 ×와 모든 연필, 제외 폴더의 ×는 전처럼 아무 일도 하지 않는다. Sources 탭에서 바꿀 수 있는 것은 전처럼 소스 루트뿐이다.

## 시험

- test/java-iml-layout.test.js: 모듈 파일의 제외 폴더와 출력 폴더를 따로 읽는 것, Project Structure에 넘기는 모듈 이름, 루트와 제외 폴더, Project 창에서는 출력 폴더가 여전히 제외 폴더인 것.
- test/desktop-project-structure.test.js: 리소스와 테스트 리소스 루트가 있는 모듈의 루트 묶음 순서와 단추 도움말.

## 설치본 결과

Windows 설치본 0.393.0(커밋 e6f0aacc)을 프로필 s160으로 띄워 _local/qa-0393/ps에서 확인했다.

- 모듈 파일만 있는 시험용 프로젝트 _local/qa-0393/ps를 새로 만들어 띄웠다. 모듈 파일 ps-tests.iml에서 src는 소스 루트, test는 테스트 소스 루트, res는 리소스 루트, tres는 테스트 리소스 루트, made는 제외 폴더이고, 출력은 프로젝트 것(out)을 쓰고 제외한다.
- 모듈 폴더 ps에서 F4를 누르자 Project Structure가 Modules의 ps-tests에서 열렸다. Name 칸은 ps-tests였다.
- Sources 탭 오른쪽에 Source Folders src, Test Source Folders test, Resource Folders res, Test Resource Folders tres, Excluded Folders made가 이 순서로 있었다. 출력 폴더 out은 없었다.
- 줄 단추의 도움말은 Unmark Source, Unmark Tests, Unmark Resource, Unmark Test Resource, 연필은 Edit properties였다.
- Cancel로 닫았고 모듈 파일은 그대로였다.
- 주 메뉴의 켜진 행은 Java 422개(꺼짐 104), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 673개로, 원본 메뉴 행 841개의 80.0%다.
