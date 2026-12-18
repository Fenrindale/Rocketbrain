# Desktop 0.342.0 Auto-import hint

Java 파일에서 엔진이 찾지 못한 클래스 이름 위에 IntelliJ IDEA처럼 자동 import 힌트가 뜬다. 힌트의 링크나 Alt+Enter로 그 클래스를 import하고, 가져올 클래스가 여럿이면 Alt+Enter가 Class to Import 목록을 먼저 연다. View ▸ Active Editor ▸ Show Import Popups와 Settings의 Auto Import ▸ Classes가 힌트를 끄고 켠다. 함께 상태 표시줄의 Code OSS 언어 상태 `{ }` 칸을 없앴다.

## 원본 기록

IntelliJ IDEA 2026.3 격리본의 관찰용 프로젝트에 직접 만든 파일 두 개(List, Path, Shelf를 import 없이 쓰는 파일과 Date를 쓰는 파일)로 보았다. 기록은 `_local/qa-0342/observed.md`, 그림은 `orig-idea/pages-0340/ai0`~`ai17`이다.

- 찾지 못한 클래스 이름 위에 한 줄짜리 힌트가 뜬다. 왼쪽부터 파란 링크 "Import class…", 가져올 클래스의 전체 이름과 물음표(예: "java.nio.file.Path?"), 흐린 "Alt+Enter"다. 힌트의 뾰족한 끝이 이름의 첫 글자를 가리키고, 힌트가 떠 있는 동안 이름에 밑줄이 그어진다.
- 힌트는 한 번에 하나다. 캐럿 줄에 그런 이름이 있으면 그 이름에, 없으면 가져올 클래스가 하나뿐인 이름에 먼저 뜬다(캐럿이 1:1일 때 List보다 Path). 가져올 클래스가 없는 Shelf에는 뜨지 않았다.
- 힌트가 떠 있을 때 Alt+Enter를 누르면 캐럿이 다른 줄에 있어도 그 클래스를 바로 import한다. import는 package 줄 아래에 빈 줄을 두고 들어가고 캐럿은 제자리에 남는다. 그다음 힌트가 다른 이름(List)으로 옮겨 갔다.
- 가져올 클래스가 여럿인 Date는 힌트에 첫 후보 "java.util.Date?"만 보였다. Alt+Enter를 누르니 캐럿 아래에 "Class to Import" 목록이 열리고 "Date (of java.util)", "Date (of java.sql)" 줄마다 JDK 이름 "< 20 >"과 라이브러리 아이콘, 오른쪽 화살표가 있었다. Escape로 닫았고(고르지 않음) 그 뒤로 Date의 힌트는 캐럿을 그 줄로 옮겨도 다시 뜨지 않았다.
- Escape를 누르면 힌트가 사라지고, 다음 캐럿 이동에서 다른 이름(List)의 힌트가 떴다. Path는 다시 뜨지 않았다.
- 링크에 마우스를 올리면 밑줄이 생기고, 누르니 후보가 둘인 List도 목록 없이 java.util.List를 바로 import했다.
- 주 메뉴 View ▸ Active Editor의 Show Indent Guides와 Show Breadcrumbs 사이에 Show Import Popups가 있다(메뉴 기록 `_local/qa-0333/origmenu.json`). DataGrip의 메뉴에는 없다.
- 상태 표시줄에 Code OSS가 JSON 파일에서 보이는 언어 상태 `{ }` 칸은 원본에 없다(orig-idea/pages-0340).

관찰이 끝난 뒤 두 파일은 처음 내용으로 되돌렸다. 그사이 실수로 덮어쓴 다른 관찰용 파일 Refs.java도 기록된 내용으로 되돌렸다.

## 바뀐 것

| 자리 | 동작 |
| --- | --- |
| Java 편집기 | 엔진이 "cannot be resolved to a type"으로 알린 이름 가운데 엔진의 Import 빠른 수정이 있는 것 위에 힌트가 뜬다. 보이는 줄만, 캐럿 줄에서 가까운 이름 여덟 개까지 묻는다 |
| 힌트를 고르는 순서 | 캐럿 줄의 이름, 그다음 후보가 하나인 이름 가운데 캐럿 줄에 가장 가까운 것, 그다음 나머지 가운데 가장 가까운 것 |
| 후보 순서 | 파일과 같은 패키지, java.lang, java.util, 다른 java 패키지, javax, 그 밖의 순서이고 같은 무리 안에서는 이름순이다. sun., com.sun., jdk.로 시작하는 JDK 내부 패키지는 뺀다 |
| Alt+Enter | 힌트가 떠 있으면 Code OSS의 빠른 수정 대신 힌트의 클래스를 import한다. 후보가 여럿이면 캐럿 아래에 Class to Import 목록을 연다. 줄마다 클래스 이름, "(of 패키지)", 오른쪽에 JDK나 모듈, 라이브러리 이름이 있다 |
| Import class… 링크 | 힌트에 보이는 클래스를 바로 import한다 |
| Escape, 고르지 않고 닫은 목록 | 그 이름의 힌트를 치운다. 파일을 고치면 다시 뜰 수 있다 |
| View ▸ Active Editor ▸ Show Import Popups | 앞에 있는 파일의 힌트를 끄고 켠다. 체크 표시가 따라간다 |
| Settings ▸ Editor ▸ General ▸ Auto Import ▸ Java ▸ Classes | 고정 표시였던 칸이 실제 설정(`rocketbrain.java.autoImport.tooltipClasses`)이 되어 힌트 전체를 끄고 켠다 |
| 상태 표시줄 | Code OSS 언어 상태 칸 `{ }`을 숨긴다 |
| DataGrip Navigate ▸ Scroll from Editor | Files 창을 먼저 열고 파일 줄은 폴더를 읽는 대로 고른다. 0.341.0 설치본에서 처음 한 번 눌렀을 때 아무것도 바뀌지 않았던 일 때문이다 |

## 원본과 다른 점과 내가 정한 것

- 후보 순서와 JDK 내부 패키지를 빼는 규칙은 내가 정했다. 원본에서 본 것은 java.util이 java.awt, java.sql보다 앞선다는 것뿐이다.
- 같은 거리의 이름이 둘이면 앞에 있는 것을 고르고, 캐럿 줄에 둘이 있으면 캐럿 뒤의 첫 이름을 고른다. 원본에서는 보지 못했다.
- 치운 힌트가 파일을 고치면 다시 뜰 수 있게 한 것과, Show Import Popups를 끈 상태를 앱을 끌 때까지만 기억하는 것은 내가 정했다.
- 목록 줄의 오른쪽 화살표(하위 메뉴)는 원본에서 열어 보지 않아서 넣지 않았다.
- 정적 메서드와 필드의 힌트(Auto Import의 Static methods and fields)와 Add unambiguous imports on the fly는 아직 없다.
- 힌트는 엔진이 파일을 다시 본 뒤에 바뀐다. 원본보다 늦게 뜰 수 있다.

## 시험

- `test/import-hint-vscode.test.js`: 후보 순서와 JDK 내부 패키지 빼기, 보이는 줄의 이름과 후보, 캐럿에서 먼 이름은 묻지 않음, 자리가 바뀐 문제는 뺌, 고른 클래스의 import, 목록의 JDK 이름, 엔진이 파일을 다시 본 뒤 workbench에 알림.
- `test/desktop-import-hint.test.js`: 힌트를 고르는 순서, 힌트의 글과 자리와 밑줄, Alt+Enter의 import와 Code OSS가 키를 받지 않음, Escape, 링크, Class to Import 목록(제목, 줄, Find 단추 없음, 고르기, 닫기), Show Import Popups, 설정, 다른 파일과 늦은 답, 화면 밖과 맨 위 줄.
- `test/desktop-workbench-auto-import.test.js`, `test/settings-editor-general-layout.test.js`: Classes 칸이 켜져 있고 Apply가 설정을 쓴다.
- `test/desktop-status-widgets.test.js`: 언어 상태 칸을 숨기는 규칙.
- `test/datagrip-files-vscode.test.js`: Scroll from Editor가 Files 창을 먼저 연다.

## 설치본 결과

설치한 0.342.0(커밋 d3aa8541)의 Java 모드에서 시험용 프로젝트의 Imports.java로 확인했다.

- 힌트가 Path 위에 "Import class… java.nio.file.Path? Alt+Enter"로 뜨고 Path에 밑줄이 그어졌다. 상태 표시줄에 `{ }` 칸이 없었다.
- 다른 점: 앱을 켤 때 Query.sql을 보여 주던 편집기에서 Imports.java로 바꾼 뒤 Alt+Enter를 누르니 힌트가 받지 않고 Code OSS의 "No code actions available"이 떴다. Code OSS는 같은 편집기에서 파일이 바뀔 때마다 편집기 노드를 새로 그리는데, 힌트가 처음 만난 노드에서만 키를 들었다. Escape도 같았다. 0.343.0에서 고친다.
- 편집기를 오른쪽으로 나눠 새로 연 편집기에서는 Alt+Enter가 힌트의 클래스를 import했다(캐럿을 옮겨 힌트가 Shelf로 바뀐 뒤라 Shelf). Escape는 힌트를 치우고 다음 힌트(Date)가 떴다. Date에서 Alt+Enter를 누르니 Class to Import 목록에 Date (of java.util)와 Date (of java.sql)이 나왔고 Enter로 java.util.Date를 import했다. 링크는 java.nio.file.Path를 import했다.
- View ▸ Active Editor ▸ Show Import Popups가 체크되어 있었고, 끄니 힌트가 사라지고 다시 켜니 돌아왔다.
- Settings ▸ Editor ▸ General ▸ Auto Import의 Classes를 끄고 Apply를 누르니 힌트가 사라졌다.
- DataGrip 모드에서 앱을 켠 직후 Navigate ▸ Scroll from Editor를 누르니 Files 창이 열리고 Query.sql이 바로 골라졌다.
- 주 메뉴의 켜진 행은 Java 418개(꺼짐 108), Database 252개(꺼짐 67)다. Test History 아래의 실행 다섯 줄을 한 행으로 세면 841행 가운데 666행, 79.2%다.
