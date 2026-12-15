# Desktop 0.306.0 Project 보기의 파일 작업

Java 모드의 Project 보기에서 파일과 폴더의 이름을 바꾸고, 지우고, 옮기고, 복사한다. 메뉴의 자리와 단축키, 창의 배치는 IntelliJ IDEA와 같다. 0.305.0까지 이 행들은 이름만 있고 꺼져 있었다.

## 원본 기록

IntelliJ IDEA 2026.3에서 시험용 프로젝트의 클래스, 열거형, 인터페이스, 애너테이션, 일반 파일, 폴더, 패키지를 골라 창을 열고 취소하며 기록했다. 기록은 `orig-idea/pages-0306/`에 있다.

- Rename(Shift+F6): 종류와 이름이 든 문구, 이름 칸, 두 열의 선택 항목, Scope, Refactor·Preview·Cancel. 파일은 확장자를 뺀 이름만 선택된다. 여러 소스 루트에 있는 패키지는 먼저 모든 폴더를 바꿀지 묻는다.
- Delete(Delete): 클래스와 파일은 Safe delete 항목이 있는 창, 폴더와 패키지는 확인 질문. 쓰이는 클래스를 Safe delete로 지우면 Conflicts Detected 창(800x600)이 사용처 트리와 코드를 보여 준다.
- Move(F6): 클래스는 패키지와 대상 폴더, 파일은 폴더. 패키지는 먼저 다른 폴더로 옮길지 다른 소스 루트로 옮길지 묻는다.
- Copy(F5): 파일과 폴더는 새 이름과 폴더. 여러 개면 폴더만 묻는다.
- Copy Path/Reference…: 가운데에 뜨는 목록. 왼쪽에 종류, 오른쪽에 복사될 글자가 있다.

잘라내기, 복사, 붙여넣기는 원본에서 실행해 보지 않았다. 사용자의 클립보드를 바꾸기 때문이다. 메뉴의 자리와 단축키만 기록과 맞췄다.

## 바꾼 것

- `desktop/workbench/rocketbrainProjectDialogs.ts`: 위 창과 목록을 그린다. 고른 답만 돌려준다.
- `src/project-files.js`: 고른 행에 맞는 문구와 선택 항목, 엔진이 준 수정의 정리, 사용처 행.
- `src/project-files-vscode.js`: 실제 작업. 클래스 이름은 Java 엔진의 이름 바꾸기로, 파일과 패키지의 이동은 엔진이 주는 import와 package 줄의 수정과 함께 한 번에 적용한다. 편집기의 Undo로 되돌릴 수 있다.
- `desktop/tree-key-selection.cjs`: 트리에서 화살표 키와 글자 입력으로 옮긴 행이 선택된다. Code OSS의 트리는 초점만 옮겨서, 전에 클릭한 행에 Delete와 Rename이 걸렸다.
- 메뉴에서 켜진 행: Cut, Copy, Copy Path/Reference…, Paste, Rename…, Delete…, Refactor의 Rename…·Move…·Copy…, Open In의 Explorer·Open in Associated Application·Path Popup·Terminal, Reload from Disk.
- `desktop/keyboard-defaults.cjs`: Project 트리의 Shift+F6, Delete, F6, F5, Ctrl+X, Ctrl+C, Ctrl+V, Ctrl+Alt+F12.

## 원본과 다른 점

- 주석과 문자열, 텍스트에서 찾기, 상속한 클래스·변수·테스트의 이름 바꾸기, Scope, Preview는 자리만 있고 꺼져 있다.
- 일반 파일에는 Safe delete가 꺼져 있다. Java 엔진은 클래스의 사용처만 안다.
- Move의 Make inner class of는 꺼져 있다. 대상 폴더 목록에는 패키지를 뺀 소스 루트가 나온다.
- 다른 소스 루트로 옮기는 창은 트리 대신 목록이다.
- Conflicts Detected의 사용처 행에는 설명 대신 그 줄의 코드가 나온다. Open in Find Window와 보기 옵션은 꺼져 있다.
- 쓸 수 없는 이름을 넣으면 알림을 닫은 뒤 창이 다시 열린다.
- Undo는 묻지 않고 바로 되돌리고, 바뀐 파일을 편집기에 연다. 원본은 먼저 묻는다.
- 잘라낸 표시는 같은 창에서만 이어진다. 프로젝트 밖의 파일은 붙여 넣지 않는다.
- Copy Path/Reference…에 Toolbox URL이 없다.
- Find Usages, Find in Files…, Replace in Files…, Safe Delete…, Reformat Code, Optimize Imports, Local History는 이 메뉴에서 아직 꺼져 있다.

## 확인

- `node --test test/project-files.test.js`
- `node --test test/desktop-project-dialogs.test.js`
- `node --test test/tree-key-selection.test.js`
- `node --test test/desktop-keyboard-defaults.test.js test/java-copy-class.test.js`

## 설치본 결과

세 번 빌드했다. 첫 빌드(CI 49478299431)와 둘째 빌드(CI 49483285112, 0b9047db)에서 찾은 결함을 고치고, 셋째 빌드(CI 49490432357, 93674d14)를 새 폴더에 설치해 해시를 맞춰 보았다. 아래는 Maven 배치의 시험용 Java 프로젝트에서 눌러 본 결과다.

셋째 빌드

- 화살표 키로 옮긴 행이 선택되고, Shift+F6과 Delete가 그 행의 이름으로 창을 연다. 화살표만으로는 파일이 열리지 않는다.
- Delete 창의 선택 항목이 한 줄씩 나온다.

둘째 빌드

- 패키지 이름을 바꾸면 파일의 package 줄과 다른 클래스의 import가 바로 디스크에 저장되고, 편집기는 열리지 않는다.
- Open In › Terminal은 고른 폴더에서 열린다.
- 쓰이는 enum을 Safe delete로 지우면 Conflicts Detected가 사용처 5개를 보이고, 옆으로 밀리지 않는다. 쓰이지 않는 클래스는 바로 지워진다.

첫 빌드

- 클래스 이름 바꾸기, 다른 패키지로 옮기기, 파일과 폴더의 복사와 옮기기, 파일 두 개와 폴더 지우기, 패키지를 옮길 때의 질문과 소스 루트 목록을 확인했다.
- Undo는 바뀐 파일을 모두 되돌린다.
- Copy Path/Reference…의 목록과 Path Popup이 열린다.
- 잘라내기, 복사, 붙여넣기, Explorer, Associated Application은 사용자의 클립보드와 다른 프로그램을 건드리므로 설치본에서 누르지 않았다. 소스 시험으로만 확인했다.

다른 점(0.307.0에서 고친다)

- Ctrl+클릭이나 Shift+화살표로 두 파일을 고르면 하나만 남을 때가 있다. 트리가 다시 그려질 때 Code OSS의 목록이 나머지 선택을 잊는다.
- 클래스 하나를 F5로 복사하는 창은 전의 배치다.
