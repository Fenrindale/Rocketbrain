# 기능별 현재 상태

- **Desktop 0.267.0 Version Control › Changelists, Shelf**: 두 모드 설정 창에 원본의 Changelists와 Shelf 페이지가 있다. Shelf의 Remove successfully applied files from the shelf는 새 설정 `rocketbrain.vcs.shelf.removeApplied`이고, 켜 두면 Git Shelf가 복원을 마친 선반을 목록에서 지운다. 나머지 줄은 기록된 값으로 비활성이다.
- **Desktop 0.266.0 Version Control › Confirmation**: 두 모드 설정 창에 원본의 Version Control › Confirmation 페이지가 Directory Mappings 앞에 있다. Gutter의 거터 상자와 스크롤 막대 상자가 편집기의 `scm.diffDecorations`(`all`, `gutter`, `none`)를 정한다. 나머지 줄은 기록된 값으로 비활성이다. 설치본에서 원본 자리를 확인했고, 스크롤 막대 상자를 끄면 `gutter`, 거터 상자를 끄면 `none`이 들어가 편집기의 표시가 그대로 바뀌었다.
- **Desktop 0.265.0 HTTP Proxy**: 두 모드 설정 창에 원본의 System Settings › HTTP Proxy 페이지가 있다. No proxy, Auto-detect proxy settings, Manual proxy configuration이 편집기의 `http.proxySupport`, `http.proxy`, `http.noProxy`에 들어가고, Manual의 HTTP·SOCKS, Host name, Port number, No proxy for가 주소와 예외 목록이 된다. 인증, 자동 설정 파일, 연결 확인 줄은 비활성이다. 설치본에서 원본 자리를 확인했고, Manual로 주소와 예외 목록을, No proxy로 `off`를 써서 다시 열어도 그대로 보였다.
- **Desktop 0.264.0 설정 창 설명문**: 설정 창의 설명, 행 아래 주석, 도움말 풍선 가운데 원본 문장을 그대로 옮긴 104곳(Advanced Settings 73곳 포함)을 Rocketbrain 문장으로 바꿨다. 행 이름과 단추, 링크는 그대로다. Tools › Terminal 페이지는 원본 자리로 20px 올렸고, Add Wildcard 칸은 원본처럼 150px다. 설치본에서 Terminal 엔진이 61.5, Cursor shape가 1219.2로 원본 자리이고, Advanced Settings와 Font의 새 문장, 150px Add Wildcard 칸을 확인했다.
- **Desktop 0.263.0 Tools › Terminal**: 두 모드 설정 창에 원본의 Tools › Terminal 페이지가 Actions on Save 다음에 있다. Terminal engine 아래 Command Completion, Project Settings, Font Settings, Application Settings 묶음과 모든 줄이 원본 자리에 있다. Start directory, Size, Line height, Shell path, Default tab name, 최소 대비, 선택 시 복사, 가운데 단추 붙여넣기, Override IDE shortcuts, Shell integration, Cursor shape는 Apply하면 편집기의 터미널 설정에 들어간다. 새 터미널 세션 이름은 Default tab name을 따르고 겹치면 번호가 붙는다. 나머지 줄은 기록된 표시로 비활성이다. File Types의 Add Wildcard 창은 원본 크기로 고쳤다. 설치본에서 Default tab name, Size, Shell path, Cursor shape, 최소 대비를 바꿔 Apply하자 설정에 들어갔고, 새 터미널은 cmd.exe로 `Shell`, `Shell (2)` 이름을 달았다. 페이지가 원본보다 20px 낮은 것은 0.264.0에서 고친다.
- **Desktop 0.262.0 Editor › File Types**: 두 모드 설정 창의 File Types가 원본처럼 Recognized File Types와 Ignored Files and Folders 두 탭이다. 첫 탭은 기록한 파일 종류와 파일 이름 패턴, hashbang 패턴을 원본 자리에 보이고, Rocketbrain이 여는 방식과 맞는 종류에서는 Rocketbrain에 등록한 패턴을 Add Wildcard, Edit Wildcard, Remove로 바꾼다. 둘째 탭은 편집기의 `files.exclude`를 바꾸며, Rocketbrain Project 보기와 Search Everywhere의 파일 찾기도 이 목록을 따른다. 나머지는 기록된 표시로 비활성이다. 자세한 내용은 [desktop-02620-file-types.md](desktop-02620-file-types.md). 설치본에서 Text에 `*.notes`를 더하고 무시 목록에 `build`를 더해 Apply하자 설정에 들어가고, Project 보기와 Ctrl+Shift+N이 build 폴더를 뺐다. Add Wildcard 창 크기는 0.263.0에서 고친다.
- **Desktop 0.261.0 Editor › Live Templates**: 두 모드 설정 창에 원본의 Live Templates 페이지가 있다. By default expand with 아래 언어 묶음 트리와 분할선이 있고, 그 아래에 고른 템플릿의 약어, 설명, 본문, Edit Variables…, Options가 원본 자리에 나온다. IntelliJ IDEA 모드 Java 묶음의 `fori`, `iter`, `main`, `serr`, `sout`는 Rocketbrain 기본 템플릿이라 상자를 끄고 Apply하면 완성 목록에서 빠진다. 나머지 줄은 기록된 표시로 비활성이다. 설치본에서 원본 자리, `sout`를 끈 뒤 Rocketbrain 후보가 빠지는 것, DataGrip SQL `col`을 확인했다. 자세한 내용은 [desktop-02610-live-templates.md](desktop-02610-live-templates.md)에 있다.
- **Desktop 0.260.0 Java 엔진 후위 완성**: Java 엔진이 내는 후위 완성 후보도 Editor › General › Postfix Completion 설정을 따른다. 페이지에서 끈 템플릿과 Enable postfix completion을 끈 상태가 엔진 후보에도 적용되고, Rocketbrain 템플릿과 겹치는 후보는 한 번만 나온다. 페이지에서 켜고 끌 수 있는 Java 줄이 여섯 개에서 스무 개로 늘었다. 설치본에서 겹치던 후보가 빠지고, 끈 템플릿과 Enable postfix completion이 엔진 후보에도 적용되는 것을 확인했다. 자세한 내용은 [desktop-02600-java-engine-postfix.md](desktop-02600-java-engine-postfix.md)에 있다.
- **Desktop 0.259.0 Database › Query Files and Consoles**: DataGrip 모드 설정 창에 원본의 Query Files and Consoles 페이지가 있다. Default file name은 새 쿼리 콘솔 이름이 되고, Template은 쿼리 콘솔과 데이터 소스에 붙은 SQL 파일의 편집기 탭 이름이 된다. 기본값이라 콘솔 탭이 원본처럼 `console [데이터 소스]`로 보인다. 변수 버튼은 커서 자리에 들어가고 미리보기가 바로 바뀐다. Use this template for query files를 끄면 쿼리 파일은 원래 이름으로 돌아간다. 위쪽 상자 세 개는 기록된 표시로 비활성이다. 설치본에서 자리, 변수 버튼과 Reset, 새 콘솔 이름, 콘솔과 쿼리 파일 탭 이름이 바뀌는 것을 확인했다. 자세한 내용은 [desktop-02590-query-files.md](desktop-02590-query-files.md)에 있다.
- **Desktop 0.258.0 Editor › General › Postfix Completion**: 두 모드 설정 창에 원본의 Postfix Completion 페이지가 있다. 상자와 Expand templates with 아래를 템플릿 트리와 설명·Before·After 칸이 원본처럼 반씩 나눈다. IntelliJ IDEA 모드에서 Enable postfix completion은 Java 후위 완성을 켜고 끄고, Java 묶음의 if, nn, null, for, var, not은 하나씩 끌 수 있다. 줄을 고르면 그 템플릿의 설명과 코드가 나온다. 나머지 줄은 기록된 표시로 비활성이다. 설정 창에서 목록 줄을 누르면 페이지가 위로 움직이던 결함도 고쳤다. 설치본에서 두 모드의 위치와, 끈 템플릿이 Java 완성에서 빠지는 것, 페이지 스크롤이 남는 것을 확인했다. Java 엔진이 따로 내는 후위 완성 후보가 이 설정과 상관없이 나오는 차이는 다음 단위에서 고친다. 자세한 내용은 [desktop-02580-postfix-completion.md](desktop-02580-postfix-completion.md)에 있다.
- **Desktop 0.257.0 Editor › General › Gutter Icons**: 두 모드 설정 창에 원본의 Gutter Icons 페이지가 있다. Show gutter icons 아래 목록에 원본의 묶음 제목과 줄이 같은 자리에 있고, 상자를 끄면 목록 전체가 비활성이 된다. Show gutter icons나 Run line marker를 끄면 Java main 옆 실행 표시가 바로 사라진다. 나머지 줄은 기록된 표시로 비활성이다. 설정 창 목록은 이제 다시 그려도 스크롤 자리를 지키고 고른 줄을 보인다. 자세한 내용은 [desktop-02570-gutter-icons.md](desktop-02570-gutter-icons.md)에 있다. 설치본에서 두 모드의 위치와, Apply 뒤 열린 Java 파일의 실행 표시가 사라지고 돌아오는 것, Auto Import 목록이 스크롤 자리를 지키는 것을 확인했다. 목록 줄을 누르면 페이지가 위로 움직이는 결함은 0.258.0에서 고친다.
- **Desktop 0.256.0 Editor › General › Console**: IntelliJ IDEA 모드 설정 창에 Console, DataGrip 모드에 Output Console 페이지가 원본 자리에 있다. Use soft wraps in console을 켜면 쿼리 결과 창의 Output 칸과 Java Run 창 출력이 긴 줄을 바꾼다. 기본은 원본처럼 꺼져 있다. 나머지 줄과 두 목록은 기록된 표시로 비활성이다. 자세한 내용은 [desktop-02560-console.md](desktop-02560-console.md)에 있다. 설치본에서 두 페이지 위치와, Apply 뒤 열린 Run 출력과 Output 칸이 바로 줄을 바꾸고 되돌아오는 것을 확인했다.
- **Desktop 0.255.0 Editor › General › Auto Import**: 두 모드 설정 창에 원본의 Auto Import 페이지가 있다. DataGrip 모드는 XML 묶음만, IntelliJ IDEA 모드는 XML, TypeScript / JavaScript, Java, Kotlin, Ktor 묶음을 원본 자리에 보인다. JavaScript와 TypeScript 상자는 완성 import를 켜고 끄고, Java의 정적 멤버 목록은 Add와 Remove로 고칠 수 있으며 Java 엔진의 완성에 쓰인다. 동작이 없는 줄은 기록된 표시로 비활성이다. 자세한 내용은 [desktop-02550-auto-import.md](desktop-02550-auto-import.md)에 있다. 설치본에서 목록이 원래 높이를 지키고 안에서 스크롤하며, Add와 Remove 뒤 Apply가 설정을 쓰는 것을 확인했다.
- **Desktop 0.254.0 Editor › General › Code Folding**: 두 모드 설정 창에 원본의 Code Folding 페이지가 있다. Show code folding arrows와 같은 줄의 Always, On mouse hover 목록, Show bottom arrows, Fold by default: 아래 언어별 묶음이 원본 자리에 있다. IntelliJ IDEA 모드에는 Java와 JavaScript 묶음이, DataGrip 모드에는 SQL 묶음이 있다. Imports는 원본처럼 처음부터 켜져 있어 파일을 열면 import 묶음이 접힌다. 동작이 없는 상자는 기록된 표시로 비활성이다. 격리 설치본에서 두 모드의 줄이 원본과 1px 안이고, Java 엔진이 뜬 뒤 import가 접히며, Imports를 끄면 새로 여는 파일의 import가 펼쳐진 채 열리는 것을 확인했다. 자세한 내용은 [desktop-02540-code-folding.md](desktop-02540-code-folding.md)에 있다.
- **Desktop 0.253.0 Editor › General › Breadcrumbs**: 두 모드 설정 창의 Editor › General 아래에 원본의 Breadcrumbs 페이지가 있다. Show breadcrumbs, Placement의 Top과 Bottom, 언어별 상자가 원본 자리에 있고 언어 상자는 Sticky Lines와 같은 열에 선다. 원본처럼 처음에는 어느 언어도 켜져 있지 않아 편집기에 breadcrumbs 줄이 없다. 언어를 켜면 그 언어의 편집기에 코드 구조 줄이 보이고, Bottom이면 편집기 아래에 선다. SQL 콘솔과 DDL 도구 막대는 언제나 편집기 위에 남는다. 설정 창에서 값을 처음 값으로 되돌리면 Apply가 꺼진다. 격리 설치본에서 처음 상태의 편집기에 줄이 없고, JSON을 켜면 편집기 아래에, Top이면 탭 아래에 줄이 서며, 콘솔 줄은 도구 막대만 보이는 것을 확인했다. 자세한 내용은 [desktop-02530-breadcrumbs.md](desktop-02530-breadcrumbs.md)에 있다.
- **Desktop 0.252.0 Editor › General › Sticky Lines와 설명 간격**: 두 모드 설정 창의 Editor › General 아래에 원본의 Sticky Lines 페이지가 있다. 첫 상자, 최대 줄 수, 언어별 상자가 편집기의 고정 줄 설정을 바꾸고, 첫 상자를 끄면 아래 줄이 비활성이 된다. 언어 상자는 원본처럼 열 순서로 세 열에 선다. 체크 상자 설명, 이름 줄, 라디오 묶음, 묶음 제목의 세로 간격을 원본 규칙대로 고쳐 Code Completion Popup과 Inline의 줄이 원본 자리와 1.5px 안에 온다. Insert selected suggestion은 원본처럼 기본으로 꺼져 있다. 설치본에서 두 모드의 Sticky Lines와 Code Completion 줄 자리, 언어별 Apply를 확인했다. 체크 상자를 처음 값으로 되돌려도 Apply가 켜진 채 남는 결함이 있다. 자세한 내용은 [desktop-02520-sticky-lines.md](desktop-02520-sticky-lines.md)에 있다.
- **Desktop 0.251.0 Editor › General › Code Completion**: 두 모드 설정 창 트리의 Editor › General 아래에 원본의 Code Completion 묶음 페이지와 Popup, Inline 페이지가 있다. Popup은 IntelliJ IDEA 모드에서 단일 제안, Command Completion, HTML, JavaScript, Parameter Info 줄을, Database 모드에서 Sort Suggestions with ML, HTML, Parameter Info, SQL 줄을 원본 순서대로 보인다. 입력 중 제안, 확정 문자로 제안 입력, 매개변수 정보 팝업과 JavaScript 제안 두 줄은 편집기 설정을 바꾸고, 나머지 줄과 Inline 페이지는 기록된 값으로 비활성이다. File Encodings 목록이 열린 채 Escape를 누르면 이제 목록만 닫힌다. 설치본에서 File Encodings 목록의 Escape가 목록만 닫는 것과 Show suggestions as you type의 Apply가 편집기 설정을 쓰고 지우는 것을 확인했다. 설명 있는 줄과 이름 줄의 세로 간격이 원본과 달라 Popup과 Inline 아래쪽 줄이 원본 자리에서 벗어나 있다. 자세한 내용은 [desktop-02510-code-completion.md](desktop-02510-code-completion.md)에 있다.
- **Desktop 0.250.0 Editor › File Encodings**: 설정 창의 File Encodings 페이지가 원본처럼 Global Encoding, Project Encoding, 경로 표, properties 파일 기본값, native-to-ascii, Create UTF-8 files 순서로 원본 자리에 있다. 인코딩 단추는 원본과 같은 목록과 More의 문자 집합 173개를 단추 아래에 열고, 고른 값은 편집기의 사용자·작업 공간·properties 인코딩 설정에 저장된다. 편집기가 쓸 수 없는 문자 집합과 Rocketbrain 동작이 없는 줄은 자리를 지키고 비활성이다. 설정 창의 스크롤 막대도 원본처럼 얇다. 설치본에서 두 모드의 줄 위치가 원본과 같고, 목록 내용과 Apply가 작업 공간 설정에 쓰는 값을 확인했다. 다만 목록이 열린 채 Escape를 누르면 설정 창 전체가 닫히는 결함이 있어 0.251.0에서 고친다. 자세한 내용은 [desktop-02500-file-encodings.md](desktop-02500-file-encodings.md)에 있다.
- **Desktop 0.249.0 설정 페이지의 세로 간격**: 설정 창 페이지의 제목 줄이 원본처럼 34px 높이이고 내용은 그 11px 아래에서 시작한다. 체크 상자와 라디오 단추 줄은 29px마다, 값 칸과 목록 줄은 40px마다 서고, 묶음 사이 간격도 원본과 같다. Editor › Code Editing, Editor › General, Editor › General › Appearance의 줄이 원본 자리와 몇 px 안에 있다. 설치본에서 Java 모드 Editor › Code Editing과 Database 모드 Data Editor and Viewer의 줄이 원본과 3px 안에 있는 것을 확인했다. 자세한 내용은 [desktop-02490-settings-spacing.md](desktop-02490-settings-spacing.md)에 있다.
- **Desktop 0.248.0 설정 트리의 프로젝트 표시**: 두 모드 설정 창 트리에서 원본이 현재 프로젝트에만 적용된다고 표시하는 줄 오른쪽 끝에 같은 표시가 있고, 그 페이지 제목 뒤에도 원본 툴팁이 있는 표시가 있다. 원본처럼 Inlay Hints 같은 몇 줄은 그 페이지를 한 번 열면 설정 창을 닫을 때까지 표시가 없다. 0.247.0 설치본에서 찾은 숫자 칸 잘림을 원본처럼 위아래 단추 없는 칸으로 고쳤고, 설정 창 목록에 원본의 아래 화살표를 넣었다. 자세한 내용은 [desktop-02480-settings-project-marks.md](desktop-02480-settings-project-marks.md)에 있다. 0.248.0 설치본에서 두 모드 트리의 표시 줄, 제목 뒤 표시와 툴팁, Inlay Hints를 연 뒤 표시가 사라지는 것, 세 자리 숫자 칸과 목록 화살표를 확인했다.
- **Desktop 0.247.0 Editor › Code Editing**: 두 모드 설정 창 트리의 General 다음에 원본의 Editor › Code Editing 페이지가 있다. Highlight on Caret Movement, Quick Documentation, Refactorings, Error Highlighting, Editor Tooltips 다섯 부분의 원본 줄이 같은 순서로 있고 IntelliJ IDEA 모드에는 Suppress with @SuppressWarnings 줄이 더 있다. 짝 괄호 강조, 캐럿 위치 요소의 사용처 강조, 마우스를 올렸을 때 문서 표시, 툴팁 지연 시간이 편집기 설정을 저장하고, 나머지 줄은 원본 값이나 Rocketbrain이 실제로 하는 값으로 꺼져 있다. 툴팁 지연 기본값을 원본처럼 500ms로 바꿨다. 0.245.0 설치본에서 찾은 Font 목록의 대체 글꼴이 빠지는 문제와 스크롤 막대 모양, 0.246.0 설치본에서 찾은 Editor › General의 패턴 상자 자리, 칸과 목록의 정렬과 폭, 꺼진 라디오 단추 표시도 고쳤다. 자세한 내용은 [desktop-02470-code-editing.md](desktop-02470-code-editing.md)에 있다. 0.247.0 설치본에서 Code Editing 네 설정의 저장, 두 모드의 줄, Editor › General의 칸 정렬과 폭, 키보드로 고른 글꼴의 대체 글꼴을 확인했고, 숫자 칸이 잘리고 목록에 화살표가 없는 것을 찾았다.
- **Desktop 0.246.0 Editor › General**: 두 모드 설정 창의 Editor › General이 원본의 Mouse Control, Soft Wraps, Virtual Space, Scroll Offset, Caret Movement, Scrolling, Rich-Text Copy, On Save 여덟 부분과 스물두 줄을 같은 배치로 보인다. Ctrl+마우스 휠 글꼴 크기, 끌어서 옮기기, 줄 바꿈 들여쓰기, 파일 끝 뒤 빈 공간, 세로 스크롤 여백, 부드러운 스크롤, 서식 있는 복사, 저장할 때 끝 공백·끝 빈 줄 지우기와 마지막 줄 바꿈 넣기의 열 줄이 편집기 설정을 저장하고, 나머지 줄은 원본 값으로 꺼져 있다. 편집기 기본값을 원본처럼 파일 끝 뒤 빈 공간 없음, 캐럿 위아래 한 줄 여백, 부드러운 스크롤로 바꿨다. Rocketbrain이 만든 Soft wrap 줄은 뺐다. 자세한 내용은 [desktop-02460-editor-general.md](desktop-02460-editor-general.md)에 있다. 0.246.0 설치본에서 끝 공백 지우기와 마지막 줄바꿈 넣기의 저장, 파일 끝 뒤 빈 공간 없음, 두 모드의 Caret Movement 값을 확인했고, 입력 칸 정렬과 폭, 패턴 상자 자리, 꺼진 라디오 단추 표시가 원본과 다른 것을 찾았다.
- **Desktop 0.245.0 Editor › Font**: 두 모드 설정 창에 원본의 Editor › Font 페이지가 있다. 왼쪽에 Font 목록, Size와 Line height, Enable ligatures, Reader mode 안내 글, 접힌 Typography Settings가 원본 자리에 있고 오른쪽에 글을 넣어 볼 수 있는 미리보기가 있다. Font 목록은 설치된 글꼴을 Monospaced와 Proportional 묶음으로 나눠 각 이름을 그 글꼴로 그린다. Line height는 원본처럼 글꼴 크기의 배수로 저장하고 Java 파일만 22px로 두던 기본값을 없앴다. Typography Settings의 Main weight, Fallback font, Character variants는 고른 글꼴 파일의 굵기와 OpenType 기능을 읽어 보이고 저장한다. Bold weight와 Reader mode 링크는 Rocketbrain에 해당 기능이 없어 꺼져 있다. Editor › General의 Font size 칸은 이 페이지로 옮겼다. 자세한 내용은 [desktop-02450-font.md](desktop-02450-font.md)에 있다. 설치본에서 글꼴 목록, 크기, 줄 높이, 합자, 굵기, 글꼴 기능이 저장되고 SQL과 Java 편집기에 같이 적용되는 것을 확인했다. 목록을 키보드로 훑을 때 대체 글꼴이 빠지는 문제와 스크롤 막대 모양은 다음 버전에서 고친다.
- **Desktop 0.244.0 Tools › Actions on Save**: 두 모드 설정 창에 원본의 Tools › Actions on Save 페이지가 있다. Action과 Activated On 표에 DataGrip은 Reformat code 한 줄, IntelliJ IDEA는 원본의 아홉 줄과 메모가 있고, 마우스를 올린 줄에 그 줄의 링크가 나타난다. Reformat code는 저장할 때 서식 맞추기(`editor.formatOnSave`), IntelliJ IDEA의 Optimize imports는 저장할 때 import 정리(`editor.codeActionsOnSave`)이며 Apply로 저장된다. Configure scope…는 Editor › Code Style의 Formatter 탭을, Configure autosave options…는 System Settings를 연다. 나머지 줄과 파일 형식 목록은 꺼져 있다. Code Style의 "Line separator:" 라벨이 두 줄로 꺾이던 것을 고쳤다. 자세한 내용은 [desktop-02440-actions-on-save.md](desktop-02440-actions-on-save.md). 설치본에서 Reformat code를 켜고 SQL 파일을 저장하면 서식이 맞춰지고, Java 모드에서 Optimize imports를 켜고 저장하면 쓰지 않는 import가 지워지며, 두 링크가 원본 자리로 가는 것을 확인했다.
- **Desktop 0.243.0 Editor › Code Style**: 두 모드 설정 창의 Editor › Code Style이 원본처럼 Scheme, Indents Detection 경고, General과 Formatter 탭이다. General의 Line separator, Hard wrap at, Visual guides, Detect and use existing file indents for editing은 편집기 설정(files.eol, editor.wordWrapColumn과 세로선, editor.rulers, editor.detectIndentation)에 이어진다. Hard wrap 기본값 120 열에 원본처럼 세로선을 긋는다. Code Style 아래 Other File Types 페이지에서 Use tab character, Tab size, Indent를 고친다. Rocketbrain만 있던 Tab size, Use spaces, Format on save 줄은 없앴다. SQL General의 Keywords 칸을 마우스로 누르면 목록이 열린다. 설치본에서 General과 Formatter 탭, 값 저장과 눈금선, Other File Types의 저장과 되돌리기, Disable, Java 모드 EditorConfig 줄, SQL Keywords 목록 클릭과 미리보기 스크롤 막대를 확인했다.
- **Desktop 0.242.0 Code Style › SQL › General**: Database 모드 설정 창에 원본의 Editor › Code Style › SQL › General 페이지가 있다. Scheme, Set from…, Indents Detection 경고, Disable formatting, Preview dialect와 탭 여덟 개(Case, Queries, DDL, Code, Expressions, Tabs and Indents, Wrapping, Code Generation)가 원본 순서이고, 표의 묶음과 줄, 값, 선택지가 원본 기록과 같다. Case 탭의 Keywords가 SQL 키워드 대소문자를 정하고 미리보기에 바로 보이며, Indents Detection의 Disable은 원본처럼 바로 감지를 끈다. 나머지 줄은 원본 값으로 꺼져 있다. Rocketbrain만 있던 Database › SQL Formatting 페이지는 없앴다. 자세한 내용은 [desktop-02420-sql-code-style.md](desktop-02420-sql-code-style.md). 설치본에서 SQL Formatting이 없어진 것, 표와 미리보기의 크기, Keywords 저장과 되돌리기, Disable의 바로 적용, 탭 기억, 표 화살표 키를 확인했다. Keywords 값 칸은 마우스로 목록이 열리지 않아 Tab과 화살표로 골랐다.
- **Desktop 0.241.0 설정 트리**: 설정 창 왼쪽 트리를 원본처럼 접고 펼친다. 맨 위 줄은 굵고, 묶음 줄을 고르면 하위 페이지 링크가 있는 묶음 페이지가 열린다. 오른쪽, 왼쪽 화살표 키로 접고 펴며, 설정 창은 마지막으로 본 줄로 열리고 그 경로만 펼쳐진다. 처음 포커스는 트리에 있고, 창 제목은 원본처럼 "Settings – <프로젝트>"다. 설치본에서 제목, 첫 포커스, 줄 모양과 위치, 화살표 키, 묶음 페이지 링크, 다시 열기를 확인했다. 자세한 내용은 [desktop-02410-settings-reopen.md](desktop-02410-settings-reopen.md).
- **Desktop 0.240.0 설정 Revert changes**: 설정 페이지를 바꾸면 원본처럼 제목 바로 뒤에 Revert changes 링크가 생기고 왼쪽 목록의 페이지 이름이 링크 색이 된다. 링크를 누르면 그 페이지만 저장된 상태로 돌아간다. Advanced Settings는 기본값과 다른 행 뒤에 Reset Setting 단추가 있다. 설치본에서 찾은 검색 칸 Escape, 섹션 제목 글자 틈, 빈 탭 줄 두 번 클릭의 새 파일, 첫 실행 화면 아래 단축키, 제목 줄 위치 문제를 고쳤다. 설치본에서 링크, 목록 표시, Reset Setting, 다른 페이지 동작과 다섯 가지 수정을 확인했다. 자세한 내용은 [desktop-02400-settings-revert.md](desktop-02400-settings-revert.md).
- **Desktop 0.239.0 설정 창 틀**: 설정 창 페이지 오른쪽 위에 원본처럼 Back, Forward, Pin Window 단추가 있다. Back과 Ctrl+Alt+Left는 바로 전에 본 페이지로 돌아가고, Forward는 원본에서 본 대로 비활성이다. Pin Window는 눌린 모양으로 비활성이고, 아래 왼쪽에 Help 단추가 비활성으로 있다. 오른쪽 단추는 원본 순서인 OK, Cancel, Apply다. 페이지 제목 줄은 스크롤해도 위에 남는다. 설치본에서 단추 위치, Back과 Ctrl+Alt+Left, 아래 단추 순서를 확인했고 제목 줄이 18px 밀려 페이지 위를 가리는 문제를 찾았다. 자세한 내용은 [desktop-02390-settings-frame.md](desktop-02390-settings-frame.md).
- **Desktop 0.238.0 Settings > Advanced Settings 원본 행 전체**: Advanced Settings에 원본의 섹션과 행이 모두 원본 순서로 있다(DataGrip 27개 섹션 114행, IntelliJ IDEA 40개 섹션 147행). Rocketbrain 동작이 있는 편집기 탭 두 번 클릭과 Find/Replace 미리보기 결과 수만 켜져 있고 나머지는 원본 값으로 비활성이다. 편집기 탭 두 번 클릭은 원본처럼 기본으로 켜진다. 위의 검색 칸은 행 이름과 섹션 이름을 어간으로 찾고 찾은 부분을 표시하며, 결과가 없으면 "Nothing found"다. Show modified only는 기본값에서 바뀐 행만 보인다. Add New Scope 창을 원본처럼 작게 고쳤다. 설치본에서 검색, Show modified only, 값 바꾸기, 탭 두 번 클릭을 확인했고 검색 칸 Escape가 설정 창을 닫는 문제 등 네 가지를 찾았다. 자세한 내용은 [desktop-02380-advanced-settings.md](desktop-02380-advanced-settings.md).
- **Desktop 0.237.0 Settings > Scopes 원본 배치**: Database 모드 Scopes 페이지가 DataGrip 원본처럼 목록 위 Add Scope, Delete, Copy Configuration, Save As 단추, "No scopes added.", 오른쪽 "Select a scope to view or edit its details here"이고 안내 글이 없다. Add Scope는 Local 항목이 있는 작은 창을 열고 Local은 이름이 "Unnamed"로 시작하는 Add New Scope 대화상자를 연다. Quick Lists 이름 칸 첫 클릭 문제와 Add Actions 창 여백을 고쳤다. 설치본에서 범위를 만들고 Apply, 다시 열기, 지우기까지 확인했고 Add New Scope 창이 너무 큰 문제를 찾았다. 자세한 내용은 [desktop-02370-settings-scopes.md](desktop-02370-settings-scopes.md).
- **Desktop 0.236.0 Settings > Quick Lists 원본 배치**: Quick Lists 페이지가 DataGrip 원본처럼 목록 위 +, − 단추, "No quick lists"와 설명 글, Display name:, Description:, 위에 +, 구분선, −, 위, 아래 단추가 있는 동작 목록이다. Add Actions to Quick List 창은 모두 펴기, 모두 접기, 검색, 단축키로 찾기(비활성), Keymap 범주 트리, OK, Cancel이다. Menus and Toolbars의 작은 창이 트리 위에 열리고 Query Execution 체크 상자가 제 크기로 보인다. 설치본에서 목록 추가, 동작 추가, Apply 저장과 두 수정 사항을 확인했다. 자세한 내용은 [desktop-02360-settings-quick-lists.md](desktop-02360-settings-quick-lists.md).
- **Desktop 0.235.0 Settings > Menus and Toolbars 동작 트리**: Menus and Toolbars가 원본 IntelliJ IDEA와 DataGrip처럼 한 트리다. 맨 위 묶음이 모드별 원본 목록과 순서이고, Main Menu 아래 메뉴와 하위 메뉴, Main Toolbar의 Left·Center·Right, Quick Actions Popup Toolbar를 펴서 편집한다. 도구 단추는 트리 위에 원본 순서로 있고 거르기 칸이 있다. 따로 있던 Quick Actions Popup Toolbar 설정 페이지는 없앴다. 이름 끝 쌍점이 두 번 보이던 문제를 고쳤다. 설치본에서 두 모드의 묶음 목록, View 항목 제거가 실제 메뉴에 반영됨, Right에 Query History 추가가 머리줄에 반영됨을 확인했다. 자세한 내용은 [desktop-02350-settings-menus-toolbars.md](desktop-02350-settings-menus-toolbars.md).
- **Desktop 0.234.0 Settings의 Settings for 줄 제거**: 원본 IntelliJ IDEA와 DataGrip처럼 Settings 페이지 맨 위에 설정 범위를 고르는 줄이 없고 애플리케이션 설정에 쓴다. 작업 공간 값이 덮고 있으면 줄 아래에 알린다. Data Editor and Viewer의 Enable local filter by default 기본값이 원본처럼 켬이다. 설치본에서 네 페이지의 줄 제거와 결과 표의 로컬 필터 기본 켬을 확인했다. 자세한 내용은 [desktop-02340-settings-scope-row.md](desktop-02340-settings-scope-row.md).
- **Desktop 0.233.0 Settings > Database > Query Execution 페이지**: Query Execution은 원본 DataGrip처럼 한 페이지에 Execute, Execute (2), Execute (3) 목록과 고른 항목의 설정을 보여 준다. 트리의 Execute 세 줄은 빠졌다. Output and Results는 Output, Results, Sessions 묶음이고 Show results in:은 설명이 붙은 라디오 단추다. User Parameters 페이지가 원본 값으로 생겼다. 세 페이지에 원본에 없던 Settings for 줄이 없다. 설치본에서 Execute 목록 전환과 Apply 저장을 확인했고, 이름 끝 쌍점이 두 번 보이는 문제를 찾았다. 자세한 내용은 [desktop-02330-settings-query-execution.md](desktop-02330-settings-query-execution.md).
- **Desktop 0.232.0 Settings > Database > Data Editor and Viewer 페이지**: 원본 DataGrip처럼 Limitations, Controls Customization, Data Presentation, Custom Number Formats, Custom Date/Time Formats, Data Sorting, Data Modification, URL Click Settings 여덟 묶음이다. 이전에 동작하던 열 줄은 그대로 동작하고 나머지는 원본 값으로 비활성이다. Filter history size 기본값이 원본처럼 10이다. File Colors 색이 Code OSS modern 탭의 채움 요소에 들어가 화면에 보인다. 설치본에서 묶음 순서, Apply, 탭 색 표시를 확인했다. 자세한 내용은 [desktop-02320-settings-data-editor.md](desktop-02320-settings-data-editor.md).
- **Desktop 0.231.0 Settings > Editor > General > Smart Keys 페이지**: 두 모드에 원본 Smart Keys 페이지가 있다. 맨 위 열 줄, Enter 묶음, 왼쪽 끝으로 돌아온 Unindent on Backspace와 Reformat on paste 목록, IDEA의 JavaDoc과 Kotlin 묶음이 원본 순서다. 괄호 짝, 따옴표 짝, 선택 감싸기 세 줄이 동작하고 나머지는 원본 값으로 비활성이다. 설치본에서 두 모드의 줄 순서와 Insert paired brackets Apply를 확인했다. 자세한 내용은 [desktop-02310-settings-smart-keys.md](desktop-02310-settings-smart-keys.md).
- **Desktop 0.230.0 Settings > Editor > General > Appearance와 Editor Tabs 페이지**: Appearance가 원본처럼 Caret, Code Structure, Presentation, Code Assistance 네 묶음과 27줄(DataGrip은 26줄)이다. 캐럿 깜빡임, 블록 캐럿, 부드러운 캐럿 이동, 줄 번호 체크와 번호 방식, 들여쓰기 안내선, 선택 텍스트 강조, 공백 표시, 인텐션 전구가 동작하고 나머지는 원본 값으로 비활성이다. Editor Tabs에는 원본의 빠진 줄(Show file extension, Mark modified, Sort tabs alphabetically 등)과 DataGrip의 Database 묶음이 들어갔다. File Colors 범위 색이 Code OSS 탭 규칙을 넘어 탭에 보인다. 설치본에서 Appearance 줄 순서와 체크 상자 Apply, 줄 번호 짝, Editor Tabs 묶음을 확인했다. 탭 색은 modern 탭의 채움 요소에 가려 0.232.0에서 고친다. 자세한 내용은 [desktop-02300-settings-editor-appearance-tabs.md](desktop-02300-settings-editor-appearance-tabs.md).
- **Desktop 0.229.0 Settings > Notifications 페이지와 종료 전 확인 기본값**: Database 모드 Notifications가 원본처럼 Display balloon notifications, Enable system notifications, Notification location, 알림 묶음 목록과 그 옵션, Don't ask again notifications 목록 순서다. 동작하는 줄은 Display balloon notifications와 Notification location이고 나머지는 원본 값으로 비활성이다. System Settings의 Confirm before exiting the IDE가 원본처럼 켜진 채 열린다. 설치본에서 종료 확인 기본값과 Notifications 줄 순서, 두 줄의 Apply를 확인했다. 자세한 내용은 [desktop-02290-settings-notifications.md](desktop-02290-settings-notifications.md).
- **Desktop 0.228.0 Settings > File Colors 페이지**: Database 모드 File Colors가 원본처럼 체크 상자 세 개 한 줄, Add, Remove, Up, Down 단추가 붙은 Scope, Color, Share through VCS 표, 안내문, Manage scopes… 링크 순서다. 편집기 탭 색은 목록 위에서부터 처음 맞는 범위의 색이다. 설치본에서 배치, 범위 추가와 삭제, Manage scopes… 이동을 확인했다. 탭 색은 Code OSS 탭 규칙에 덮여 보이지 않아 0.230.0에서 고친다. 자세한 내용은 [desktop-02280-settings-file-colors.md](desktop-02280-settings-file-colors.md).
- **Desktop 0.227.0 Settings 트리 순서와 System Settings 고침**: Settings 왼쪽 트리가 원본 순서다. Java 모드는 Appearance & Behavior, Keymap, Editor, Plugins, Version Control, Build, Execution, Deployment, Advanced Settings 순서이고, Database 모드는 Database 묶음이 맨 위다. Database 모드에는 DataGrip에 없는 Java와 Build Tools 페이지가 보이지 않는다. System Settings의 Confirm before exiting the IDE가 원본처럼 켜진 채 열리고, 이름 뒤 콜론과 Sync external changes 아래 줄 들여쓰기가 원본과 같다. 설치본에서 두 모드의 트리 순서와 콜론, 들여쓰기를 확인했다. Confirm before exiting the IDE 기본값은 확장에서 정할 수 없어 0.229.0에서 고친다. 자세한 내용은 [desktop-02270-settings-tree-order.md](desktop-02270-settings-tree-order.md).
- **Desktop 0.226.0 Settings > System Settings 페이지**: System Settings가 원본처럼 맨 위 두 줄, Project 묶음, Files 묶음 순서다. Confirm before exiting the IDE, Reopen projects on startup, Open project in, Default project directory(Java 모드), Move files to the bin, 다른 앱으로 옮길 때 저장이 동작하고 나머지 줄은 원본 값으로 비활성이다. 다른 앱으로 옮길 때 저장이 기본값이다. 설치본에서 Java와 Database 모드의 줄 순서와 Move files to the bin 저장을 확인했고, 종료 전 확인 기본값, 이름 뒤 콜론, 들여쓰기 차이는 0.227.0에서 고친다. 자세한 내용은 [desktop-02260-settings-system-settings.md](desktop-02260-settings-system-settings.md).
- **Desktop 0.225.0 숨어 있던 Problems가 열린 파일을 따라감**: Problems가 숨어 있는 동안 연 파일도 Problems를 열면 File 탭에 바로 보인다. Project Structure와 Build Artifacts 대화상자 코드를 별도 파일로 옮겨 workbench 원본 파일 크기에 여유를 만들었다. 설치본에서 Database 모드로 숨은 동안 연 bad.json의 오류 세 줄이 Alt+6에 바로 보이고 Project Structure가 그대로 열리는 것을 확인했다. 자세한 내용은 [desktop-02250-problems-follows-open-file.md](desktop-02250-problems-follows-open-file.md).
- **Desktop 0.224.0 Settings > Appearance 페이지**: Appearance 페이지가 원본의 줄 순서, 묶음(UI Options, Tree Views, Tool Windows, Presentation Mode, Antialiasing), 두 칸 배치를 따른다. Theme, Sync with OS, Compact mode, Keep popups open for toggle items, Main menu, Smooth scrolling, Show indent guides, Show tool window bars, Show tool window names가 동작하고 나머지 줄은 원본 값으로 비활성이다. 들여쓰기 안내선 끔, 부드러운 스크롤 켬이 기본값이다. 설치본에서 Java 모드로 두 칸 배치, 도구 창 이름 켜기, Light 2026 테마 적용을 확인했다. 자세한 내용은 [desktop-02240-settings-appearance.md](desktop-02240-settings-appearance.md).
- **Desktop 0.223.0 DataGrip 모드 Problems와 빈 Problems 안내문**: DataGrip 모드 Problems도 Problems, File, Project Errors 머리글과 왼쪽 단추 줄, Speed Search를 쓴다. DataGrip View Options에는 Debugger Suggestion이 없다. Show Quick-Fixes는 고른 문제가 있을 때만 활성이다. 문제가 없을 때 안내문은 원본처럼 가로 가운데, 위에서 1/3 자리에 나온다. 설치본에서 두 모드의 머리글, 단추 줄, View Options, Speed Search, 빈 안내문 자리를 확인했다. 자세한 내용은 [desktop-02230-datagrip-problems-and-empty-message.md](desktop-02230-datagrip-problems-and-empty-message.md).
- **Desktop 0.222.0 Problems 단추 줄과 Speed Search, Terminal에서 IDE 단축키**: IntelliJ IDEA 모드 Problems 트리 왼쪽에 View Options, Show Quick-Fixes, Open Editor Preview(비활성) 단추 줄이 있다. View Options는 원본 목록이고 Warning, Weak Warning, Severity가 동작한다. Problems 트리에서 글자나 Ctrl+F로 Speed Search가 열린다. Terminal에 초점이 있을 때 원본이 IDE에 넘기는 Alt+숫자, Shift+Escape, Ctrl+Shift+A 같은 키를 모드별로 IDE 명령으로 보낸다. 설치본에서 단추 줄, View Options, Speed Search, 두 모드의 Terminal 키를 눌러 확인했다. 자세한 내용은 [desktop-02220-problems-toolbar-and-terminal-keys.md](desktop-02220-problems-toolbar-and-terminal-keys.md).
- **Desktop 0.221.0 Problems 머리글의 File과 Project Errors 탭**: IntelliJ IDEA 모드 Problems 머리글이 제목, File 탭(연 파일의 문제 수), Project Errors 탭, Options, Hide 순서다. File은 연 파일의 모든 문제, Project Errors는 모든 파일의 오류만 보인다. Terminal과 Problems의 Options, Hide가 머리글 오른쪽 끝에 있다. 자세한 내용은 [desktop-02210-problems-header-tabs.md](desktop-02210-problems-header-tabs.md). 설치본에서 File 수, Project Errors, 파일을 바꿀 때 File 수가 바뀌는 것과 Terminal 단추 위치를 확인했다. Problems 트리의 Speed Search는 아직 없다.
- **Desktop 0.220.0 Terminal 머리글의 세션 탭**: Terminal 머리글이 원본처럼 제목, 세션마다 탭(Local, Local (2)), New Tab, New Predefined Session, Options, Hide 순서다. 탭을 누르면 그 세션으로, ×는 그 세션을 닫고, 오른쪽 클릭은 Rename Session 목록을 연다. ⌄는 찾은 셸과 Settings 목록이다. DataGrip Files의 Hide Files도 Files가 활성일 때만 보인다. 자세한 내용은 [desktop-02200-terminal-header-tabs.md](desktop-02200-terminal-header-tabs.md). 설치본에서 새 탭, 셸 목록의 Command Prompt, 탭 바꾸기, 탭 오른쪽 클릭 목록, ×로 닫기를 확인했다. Options와 Hide가 탭 뒤에 붙는 문제는 0.221.0에서 고친다.
- **Desktop 0.219.0 활성 도구 창에만 보이는 머리글 단추**: 왼쪽과 오른쪽 도구 창은 마지막으로 누르거나 초점을 받은 도구 창, 또는 마우스가 올라간 도구 창의 머리글에만 단추를 보인다. 편집기로 가면 모두 숨는다. 아래 도구 창과 DataGrip Database Explorer 도구 모음 줄은 늘 보인다. 자세한 내용은 [desktop-02190-active-tool-window-header.md](desktop-02190-active-tool-window-header.md). 설치본에서 Project, Structure, Terminal, Database Explorer, Files 머리글이 초점에 따라 바뀌는 것을 확인했다. DataGrip Files의 Hide Files가 늘 보이는 문제는 0.220.0에서 고친다.
- **Desktop 0.218.0 Structure 한 번 눌러 이동하기와 도구 창 머리글 정리**: Structure 줄을 한 번 누르면 편집기가 그 요소로 가고, Structure Options의 Navigate with Single Click이 이를 켜고 끈다. DataGrip 모드에서 혼자 있는 Database Explorer도 단추가 머리글 아래 줄에 있다. Hide가 있는 머리글은 Code OSS의 X와 최대화 단추를 보이지 않는다. 자세한 내용은 [desktop-02180-structure-single-click.md](desktop-02180-structure-single-click.md). 설치본에서 Structure 줄을 한 번 누르면 커서가 가고, 그 동작을 끄면 두 번 눌러야 가는 것을 확인했다. Terminal 머리글에 X가 없고, Database Explorer 단추가 머리글 아래 줄에 있는 것도 확인했다.
2026-12-12 **Desktop 0.217.0 Project 머리글 단추와 도구 창 Hide 단추 개발 릴리즈.** IntelliJ IDEA 모드 Project 머리글 단추가 원본처럼 New File or Directory…, Select Opened File, Expand Selected, Collapse All, Options, Hide 순서다. 모든 도구 창 머리글이 Options 다음의 Hide로 끝난다. File > Reload All from Disk가 Project 나무도 다시 읽는다. 자세한 내용은 [desktop-02170-project-header-buttons.md](desktop-02170-project-header-buttons.md). 설치본에서 Project 머리글 단추 여섯 개가 원본 순서로 보이고 각각 동작하며, Project와 Terminal 머리글의 Hide가 그 도구 창을 닫는 것을 확인했다. Terminal 머리글에 Code OSS의 X가 함께 남는 문제는 0.218.0에서 고친다.

2026-12-12 **Desktop 0.216.0 나뉜 동안의 Project 머리글, Alt+2, Structure 선택 따라가기 개발 릴리즈.** Structure나 Bookmarks가 아래에 나뉘어도 Project 단추가 원본처럼 `Project ⌄` 머리글 줄에 있다. DataGrip Files도 둘째 줄이 없어졌다. Alt+2는 원본처럼 Bookmarks를 열지 않는다. Structure Options의 Always Select Opened Element가 Code OSS 개요의 Follow Cursor를 켜고 끈다. 자세한 내용은 [desktop-02160-split-header-row.md](desktop-02160-split-header-row.md). 설치본에서 IntelliJ IDEA·Database 모드 모두 나뉜 동안 머리글이 한 줄이고, Alt+2가 아무것도 열지 않고, Always Select Opened Element를 켜면 Structure가 커서를 따라가는 것을 확인했다.

2026-12-12 **Desktop 0.215.0 혼자 남은 Structure 머리글과 Bookmarks 막대 단추 개발 릴리즈.** 위 도구 창을 숨겨 혼자 남은 Structure의 머리글도 View Options, Options를 가지고 Code OSS 단추는 숨는다. IntelliJ IDEA 모드에서 Bookmarks를 한 번 열면 원본처럼 왼쪽 막대 Structure 아래에 Bookmarks 단추가 생긴다. 자세한 내용은 [desktop-02150-structure-alone-bookmarks-bar.md](desktop-02150-structure-alone-bookmarks-bar.md). 설치본에서 혼자 남은 Structure 머리글의 View Options가 SQL 목록을 열고, Alt+2 뒤 Bookmarks 단추가 Structure 아래에 남는 것을 확인했다.

2026-12-12 **Desktop 0.214.0 Structure View Options 개발 릴리즈.** Structure 칸 머리글이 원본처럼 View Options, Options, Hide 단추를 가진다. View Options는 Java 파일이면 IntelliJ IDEA 목록, SQL 파일이면 DataGrip 목록을 열고, Alphabetically, By Kind, Fields는 Code OSS Outline 정렬과 설정을 바꾼다. DataGrip 모드 Structure 메뉴도 원본 행이고, 혼자 남은 Structure의 위 제목도 `Structure`다. 설치본에서 두 모드의 머리글 단추, Java와 SQL 목록, SQL 개요의 이름순 정렬과 되돌리기, DataGrip 메뉴, 혼자 남은 제목을 확인했다. 자세한 내용은 [desktop-02140-structure-view-options.md](desktop-02140-structure-view-options.md).

2026-12-12 **Desktop 0.213.0 위 도구 창을 숨겨도 아래 칸 유지 개발 릴리즈.** 나뉜 두 도구 창이 원본처럼 따로 열리고 닫힌다. Project, Database Explorer, Files를 숨기면 아래 Bookmarks나 Structure가 그 쪽을 혼자 다 쓰고, 위 도구 창을 다시 열면 다시 반씩 나뉜다. IntelliJ IDEA 모드에서 Bookmarks와 Structure는 같은 왼쪽 아래 자리라서 하나만 열린다. Structure 칸 제목은 `Structure`로 보인다. 설치본에서 두 모드의 숨기기와 다시 나누기, Alt+2와 Alt+1을 확인했다. 혼자 남은 Structure의 위 제목은 아직 `Outline`이다. 자세한 내용은 [desktop-02130-split-top-hide.md](desktop-02130-split-top-hide.md).

2026-12-12 **Desktop 0.212.0 Structure 아래 칸 개발 릴리즈.** Structure가 원본처럼 다른 도구 창 아래 절반에 열린다. IntelliJ IDEA 모드는 Project 아래, DataGrip 모드는 오른쪽 Files 아래다. Structure 칸 머리글에 제목, 단추, Options, Hide가 있고, 두 번째 누르기와 Hide와 Shift+Esc는 Structure만 닫는다. 모드를 바꿔도 Project 아래에 연 Structure가 그대로 남는다. 설치본에서 두 모드의 Alt+7 나눔, 칸 머리글 단추, Hide를 확인했다. 칸 제목은 아직 `Outline`이다. 자세한 내용은 [desktop-02120-structure-split.md](desktop-02120-structure-split.md).

2026-12-12 **Desktop 0.211.0 Switcher 오른쪽 분할 단추 개발 릴리즈.** Switcher에서 고른 파일 행 오른쪽 끝에 원본처럼 `Open in Right Split` 단추가 생겼다. 누르면 그 파일을 오른쪽 분할에 열고 Switcher를 닫는다. 왼쪽 도구 창이 여러 칸으로 나뉠 때 머리글에 보이던 Code OSS의 `Views and More Actions...` 단추는 숨겼다. 설치본에서 고른 행에만 보이는 단추, 누르면 오른쪽 묶음에 열리는 것, 숨겨진 Code OSS 단추를 확인했다. 자세한 내용은 [desktop-02110-switcher-split.md](desktop-02110-switcher-split.md).

2026-12-12 **Desktop 0.210.0 Bookmarks 왼쪽 아래 칸 개발 릴리즈.** 왼쪽에 Project(IntelliJ IDEA 모드)나 Database Explorer(DataGrip 모드)가 열려 있을 때 Bookmarks를 열면, 원본처럼 그 아래 두 번째 칸에 반씩 나뉘어 열린다. Bookmarks 칸 머리글에는 제목, 목록 단추, Options, Hide가 있고, Hide와 Shift+Esc는 Bookmarks만 닫는다. Alt+2도 같은 자리로 연다. 설치본에서 두 모드 모두 반씩 나뉜 자리, 칸 머리글 단추와 메뉴, Hide 뒤 위 도구 창이 다시 왼쪽을 다 쓰는 것을 확인했다. 자세한 내용은 [desktop-02100-bookmarks-split.md](desktop-02100-bookmarks-split.md).

2026-12-12 **Desktop 0.209.0 Bookmarks 머리글 개발 릴리즈.** Bookmarks 도구 창 머리글이 원본 IntelliJ IDEA와 DataGrip처럼 아이콘 단추 `Create Bookmark List…`, `Rename Bookmark List…`, `Expand All`, `Collapse All`을 갖는다. 이름 바꾸기는 고른 목록의 책갈피와 기본 목록을 함께 옮기고, 기본 목록은 목록 행 우클릭으로 정한다. 두 모드 모두 머리글 Options 메뉴와 우클릭 메뉴가 원본 행을 따른다. 설치본에서 단추 자리, 두 메뉴, 목록 만들기와 이름 바꾸기, 모두 접기와 펼치기를 확인했다. 자세한 내용은 [desktop-02090-bookmarks-header.md](desktop-02090-bookmarks-header.md).

2026-12-12 **Desktop 0.208.0 Editor Tabs 설정 페이지 개발 릴리즈.** Settings › Editor › General › Editor Tabs가 원본 IntelliJ IDEA처럼 Appearance, Tab Order, Opening Policy, Closing Policy 네 묶음으로 나뉜다. `Show tabs in`은 라디오 단추로 바뀌어 첫 단추 아래에 `Scroll the tabs panel`과 `Squeeze tabs`가 들여 놓이고, Closing Policy의 두 선택도 라디오가 됐다. `Close button position`과 `Open new tabs at the end`가 생겼다. 설치본에서 네 묶음과 라디오 배치, `Multiple rows`를 누르면 중첩 라디오가 꺼지는 것을 확인했다. 자세한 내용은 [desktop-02080-editor-tabs-page.md](desktop-02080-editor-tabs-page.md).

2026-12-12 **Desktop 0.207.0 Ctrl+Tab Switcher 모양과 DataGrip Bookmarks 개발 릴리즈.** Ctrl+Tab으로 연 Switcher가 원본처럼 도구 창 단축키와 Recent Locations 행 없이 열리고, 도구 창을 고르면 아래쪽에 `Activate tool window: 이름`이 나온다. 터미널에 초점이 있을 때도 Ctrl+Tab이 Switcher를 연다. DataGrip 모드의 Switcher와 More 목록에서 Bookmarks 도구 창을 연다. 설치본에서 Ctrl+Tab 모양, `Activate tool window` 글자, 바로가기 `b`, 터미널에서 Ctrl+Tab을 확인했다. 자세한 내용은 [desktop-02070-switcher-quick.md](desktop-02070-switcher-quick.md).

2026-12-12 **Desktop 0.206.0 Settings 폼 배치와 터미널 Ctrl+Tab 개발 릴리즈.** Settings에서 목록으로 만든 페이지(Editor Tabs, General 등)가 원본 IntelliJ IDEA와 DataGrip의 폼처럼 놓인다. 체크박스는 이름 앞에, 다른 항목은 `이름: [값]`으로 한 줄에 오고, 항목마다 붙던 설명 줄은 툴팁으로 옮겼다. 설치본에서 Editor Tabs 페이지 배치와 체크박스 누르기를 확인했다. 터미널에서 Ctrl+Tab으로 Switcher를 여는 것은 건너뛰기 목록만 고쳐 설치본에서 아직 열리지 않았고, 0.207.0에서 키 바인딩을 더해 고친다. 자세한 내용은 [desktop-02060-settings-form.md](desktop-02060-settings-form.md).

2026-12-12 **Desktop 0.205.0 Switcher 개발 릴리즈.** Ctrl+Tab을 누르면 원본 IntelliJ IDEA와 DataGrip처럼 창 가운데에 Switcher가 열린다. 왼쪽에 도구 창이 바로가기 글자와 단축키와 함께, 오른쪽에 최근 파일이 나오고, 아래쪽에 고른 항목의 위치가 보인다. Ctrl을 떼면 고른 항목을 연다. 전에는 화면 위쪽 빠른 선택 상자에 편집기와 도구 창이 한 목록으로 나왔다. 설치본 DataGrip 모드에서 Switcher의 위치와 행, Ctrl 떼기, 화살표, 바로가기 글자, Recent Locations 행을 확인했다. 터미널에 초점이 있을 때 Ctrl+Tab이 셸로 가는 것은 0.206.0에서 고친다. 자세한 내용은 [desktop-02050-switcher.md](desktop-02050-switcher.md).

2026-12-12 **Desktop 0.204.0 옆 막대 More 목록 개발 릴리즈.** IntelliJ IDEA 모드 왼쪽 도구 창 막대의 `⋯`를 누르면 원본처럼 단추 오른쪽에 막대에 없는 도구 창의 목록이 단축키와 함께 열린다. Remove from Sidebar로 뺀 Project도 이 목록에 `Project Alt+1`로 나온다. 전에는 화면 위쪽 빠른 선택 상자에 모든 도구 창이 나왔고, 뺀 Project는 목록에서도 숨었다. 설치본에서 원본과 같은 10행, Project를 뺀 뒤 `Project Alt+1` 행, 그 행으로 Project 되돌리기를 확인했다. 자세한 내용은 [desktop-02040-side-more-tool-windows.md](desktop-02040-side-more-tool-windows.md).

2026-12-11 **Desktop 0.203.0 More Tool Windows 목록 개발 릴리즈.** DataGrip 모드 상단 도구 창 막대의 `⋯`를 누르면 원본 DataGrip처럼 단추 바로 아래에 도구 창 20개의 목록이 열린다. 행마다 아이콘, 이름, 단축키가 있고, 막대에 있는 도구 창은 핀을 보인다. 핀을 누르면 막대에서 빼거나 넣고 목록은 열린 채다. 전에는 화면 위쪽 빠른 선택 상자에 세 개만 나왔다. 설치본에서 목록 위치와 행, Files 핀으로 막대에서 빼기, 화살표 이동, Services 행으로 도구 창 열기를 확인했다. 자세한 내용은 [desktop-02030-more-tool-windows.md](desktop-02030-more-tool-windows.md).

2026-12-11 **Desktop 0.202.0 미리보기 탭 끄기 개발 릴리즈.** Settings의 Editor › General › Editor Tabs에 있는 Enable preview tab이 원본 IntelliJ IDEA와 DataGrip처럼 기본으로 꺼져 있다. 열린 파일은 늘 일반 탭이 된다. 전에는 Code OSS 기본값대로 켜져 있었다. 설치본에서 이 설정이 꺼져 있고, Files에서 두 파일을 차례로 더블클릭하면 일반 탭 두 개가 남는 것을 확인했다. 자세한 내용은 [desktop-02020-preview-tab-off.md](desktop-02020-preview-tab-off.md).

2026-12-11 **Desktop 0.201.0 더블클릭으로 열기 개발 릴리즈.** Project 트리나 Files 트리에서 파일을 한 번 누르면 원본 IntelliJ IDEA와 DataGrip처럼 선택만 하고, 더블클릭하면 연다. 전에는 한 번 누르면 미리보기 탭으로 열렸다. 명령이 달린 다른 트리 행도 더블클릭으로 실행한다. 설치본에서 Files의 `observe.sql`과 Database Explorer의 표 `departments`가 한 번 누르면 선택만 되고 더블클릭하면 한 번 열리는 것을 확인했다. 자세한 내용은 [desktop-02010-open-on-double-click.md](desktop-02010-open-on-double-click.md).

2026-12-11 **Desktop 0.200.0 트리 더블클릭 펼치기 개발 릴리즈.** 트리 행을 한 번 누르면 원본 IntelliJ IDEA와 DataGrip처럼 선택만 하고, 더블클릭하면 펼치거나 접는다. 전에는 Code OSS 기본값대로 한 번 누르면 펼쳐졌다. Database Explorer의 표와 뷰는 더블클릭하면 데이터를 열고 행은 펼치지 않는다. 파일이나 명령이 달린 행을 한 번 누르면 여는 동작은 아직 남아 있다. 설치본에서 데이터 소스와 스키마, 표 폴더, Files의 폴더가 더블클릭으로만 펼쳐지고, 표 `departments`를 더블클릭하면 데이터가 열리고 행은 접힌 채인 것을 확인했다. 자세한 내용은 [desktop-02000-tree-double-click.md](desktop-02000-tree-double-click.md).

2026-12-11 **Desktop 0.199.0 편집기 최소 크기 개발 릴리즈.** 도구 창을 최대화하거나 경계를 끌 때 편집기가 원본 IntelliJ IDEA와 DataGrip처럼 가로세로 30px까지 줄어든다. 전에는 Code OSS 기본값 때문에 가로 216px, 세로 70px에서 멈췄다. 설치본에서 Files를 최대화하면 편집기가 26px 폭, Database Output을 최대화하면 위쪽 부분이 30px 높이가 되고, 다시 누르면 돌아오는 것을 확인했다. 자세한 내용은 [desktop-01990-editor-min-size.md](desktop-01990-editor-min-size.md).

2026-12-11 **Desktop 0.198.0 데이터 소스 한 번 클릭 개발 릴리즈.** Database Explorer에서 연결되지 않은 데이터 소스를 한 번 누르면 원본 DataGrip처럼 선택만 한다. 전에는 바로 연결을 시작해 비밀번호 입력 창이 열렸다. 연결은 더블클릭이나 오른쪽 클릭 메뉴의 Connect로 한다. 원본에서는 연결을 끊은 데이터 소스도 전에 읽은 자식과 펼치기 단추를 보여 주지만, Rocketbrain은 아직 그렇지 않다. 설치본에서 한 번 누르면 선택만 되고, 더블클릭하면 비밀번호 입력 창이 한 번 열리는 것을 확인했다. 펼칠 수 있는 행은 아직 한 번 누르면 펼쳐진다. 원본 DataGrip과 IntelliJ IDEA는 더블클릭으로 펼친다. 자세한 내용은 [desktop-01980-source-single-click.md](desktop-01980-source-single-click.md).

2026-12-11 **Desktop 0.197.0 Files 기본 폭 개발 릴리즈.** DataGrip 모드 기본 레이아웃에서 Files 도구 창이 원본처럼 창 폭의 4분의 1이다. 전에는 Database Explorer와 같은 3분의 1이라 편집기가 좁았다. 기본 레이아웃을 이미 쓰던 창은 Files 폭을 그대로 두고, 기본 레이아웃으로 되돌리면 새 폭이 된다. 설치본에서 1400px 창의 Files가 342px, Database Explorer가 463px이었고, Files를 줄인 뒤 Shift+F12를 누르면 342px로 돌아왔다. 자세한 내용은 [desktop-01970-files-width.md](desktop-01970-files-width.md).

2026-12-11 **Desktop 0.196.0 옆 도구 창 최대화 개발 릴리즈.** 왼쪽과 오른쪽 도구 창의 Maximize Tool Window(Ctrl+Shift+', Resize 메뉴)가 원본 DataGrip처럼 편집기 폭만 가져가고, 반대쪽 도구 창과 아래 도구 창은 크기를 지킨다. 다시 누르면 전 폭으로 돌아온다. 전에는 오른쪽 도구 창에서 편집기와 다른 도구 창이 모두 사라졌고, 왼쪽 도구 창에는 이 동작이 없었다. 설치본에서 Files와 Database Explorer가 편집기 폭만 가져가고(편집기 216px) 반대쪽과 아래 도구 창은 그대로인 것을 확인했다. 자세한 내용은 [desktop-01960-side-maximize.md](desktop-01960-side-maximize.md).

2026-12-11 **Desktop 0.195.0 Database Output Group Tabs 개발 릴리즈.** Database Output의 Options 메뉴에서 Group Tabs를 켜면 원본 DataGrip처럼 Output 탭과 결과 탭이 선택된 탭 제목의 단추 하나(`Output ▾`)로 묶이고, 단추를 누르면 탭 목록이 열린다. 새 DataGrip 레이아웃에서 처음 여는 Database Output은 원본처럼 창 높이의 3분의 1이다. Database Output에 포커스가 있을 때 Ctrl+Shift+'와 Shift+Escape가 다른 아래 도구 창처럼 돈다. 설치본에서 Group Tabs 켜기와 끄기, 묶인 단추의 목록, 처음 연 Database Output 높이(850px 창에서 292px), Database Output 로그에서 Ctrl+Shift+'와 Shift+Escape를 확인했다. 자세한 내용은 [desktop-01950-group-tabs.md](desktop-01950-group-tabs.md).

2026-12-11 **Desktop 0.194.0 아래 도구 창 전체 너비 개발 릴리즈.** Database Output, Terminal, Problems 같은 아래 도구 창이 원본 IntelliJ IDEA와 DataGrip처럼 왼쪽과 오른쪽 도구 창 아래까지 창 전체 너비를 차지한다. Maximize Tool Window(Ctrl+Shift+')는 아래 도구 창에 창 높이를 주고 다시 누르면 전 높이로 돌린다. 0.193.0의 한 줄 머리글도 이 버전으로 나간다. 좁은 도구 창에서 결과 탭 제목이 접히지 않고, ⋮ 메뉴가 열리면 메뉴가 포커스를 받아 Escape로 닫힌다. 설치본에서 DataGrip 모드의 Database Output과 Java 모드의 Terminal이 창 너비를 차지하고, Resize 메뉴와 Terminal의 Ctrl+Shift+'로 최대화와 복원이 됐다. Database Output 웹뷰에 포커스가 있을 때는 Ctrl+Shift+'와 Shift+Escape가 먹지 않았다. 자세한 내용은 [desktop-01940-bottom-tool-windows.md](desktop-01940-bottom-tool-windows.md).

2026-12-11 **Desktop 0.193.0 Database Output 머리글 개발 릴리즈.** Database Output의 머리글이 원본 DataGrip처럼 한 줄이 됐다. 제목 `Database Output`, Output과 결과 탭, 콘솔 단추, Open Client in Editor, Options(⋮), Hide(—)가 이 순서로 놓인다. 전에는 Code OSS 제목 줄이 따로 있고 탭 줄이 그 아래에 있었다. Options는 원본 행 순서(Close All, Group Tabs, View Mode, Move to, Resize, Remove from Sidebar, Hide, Help)를 보이고, Close All은 결과 탭을 모두 닫는다. Output 탭의 오른쪽 클릭 메뉴도 원본 행을 보인다. Group Tabs, Remove from Sidebar, Help는 아직 비활성이다. 설치본 검사에서 좁은 도구 창의 탭 접힘과 ⋮ 메뉴의 Escape 문제를 찾아 릴리즈로 올리지 않았고, 0.194.0에서 고쳤다. 자세한 내용은 [desktop-01930-output-header.md](desktop-01930-output-header.md).

2026-12-11 **Desktop 0.192.0 UNION 가지 Statements 개발 릴리즈.** 최상위 UNION, INTERSECT, EXCEPT가 있는 문장에서 Ctrl+Enter를 누르면 원본 DataGrip처럼 캐럿이 든 가지와 문장 전체를 Statements 팝업에 보인다. 캐럿이 문장 끝에 있으면 문장 시작 위치로 보아 첫 가지를 보이고, 마지막 가지 뒤의 ORDER BY나 LIMIT 안에 있으면 묻지 않고 문장 전체를 실행한다. 가지 안의 하위 쿼리는 하위 쿼리, 가지, 문장 전체 순서로 보인다. 가지가 없는 문장은 끝에서 전처럼 바로 실행한다. 설치본의 MySQL 콘솔에서 첫 가지, 둘째 가지, 문장 끝, ORDER BY 안의 캐럿이 원본 기록과 같은 팝업과 실행을 보였고, 팝업에서 고른 가지만 실행되는 것을 확인했다. 자세한 내용은 [desktop-01920-union-statements.md](desktop-01920-union-statements.md).

2026-12-11 **Desktop 0.191.0 서버 Count Rows 개발 릴리즈.** MySQL·MariaDB 콘솔 결과의 Count Rows(`of 501+`)를 누르면 원본 DataGrip처럼 COUNT 문장을 같은 콘솔에서 실행하고 `of 1,200`을 보인다. Output에는 COUNT 문장과 `completed in N ms`가 쓰인다. 단순한 SELECT는 선택 목록을 `COUNT(*)`로 바꾸고 ORDER BY를 빼며, GROUP BY·DISTINCT·UNION 쿼리는 `SELECT COUNT(*) FROM (…) t`로 감싼다. 센 수는 다른 쪽으로 가도 유지되고 Last Page가 마지막 쪽을 안다. LIMIT 쿼리는 원본과 달리 결과에 나온 행 수를 센다. 설치본에서 1,200행 WITH 쿼리의 Count Rows가 `WITH … SELECT COUNT(*) FROM …`를 실행하고 `completed in 13 ms`, `of 1,200`을 보인 뒤 Next Page와 Last Page에서도 유지되는 것을 확인했다. 자세한 내용은 [desktop-01910-count-rows.md](desktop-01910-count-rows.md).

2026-12-11 **Desktop 0.190.0 콘솔 결과 다음 쪽 개발 릴리즈.** MySQL·MariaDB 콘솔 결과의 떠 있는 페이지 막대에서 First Page, Previous Page, Next Page, Last Page를 누르면 원본 DataGrip처럼 문장을 같은 콘솔에서 다시 실행하고 그 쪽을 서버에서 읽는다. Output에는 `500 rows retrieved starting from 501 in … ms (execution: …, fetching: …)`가 쓰이고 행 번호는 501부터 이어진다. 읽기 문장만 다시 실행하며, `WITH` 읽기 문장은 이제 SELECT처럼 읽기로 분류한다. 콘솔 문장의 5초 시간 제한을 없애 끝나거나 Cancel Running Statements로 멈출 때까지 실행한다(상한 하루). Count Rows는 아직 원본처럼 `SELECT COUNT(*)`를 실행하지 않고 클라이언트가 센다. 설치본에서 1,200행 결과의 Next Page(`501-1,000`, 첫 행 501), Last Page(`1,001-1,200`, 200행), First Page와 쪽마다 쓰인 Output 줄을 확인했다. 자세한 내용은 [desktop-01900-console-pages.md](desktop-01900-console-pages.md).

2026-12-11 **Desktop 0.189.0 Output Connected 줄 개발 릴리즈.** Database Output의 Output 기록에 원본 DataGrip처럼 콘솔이 새 서버 연결로 처음 실행할 때 `[시각] Connected` 줄을 쓰고, 행을 돌려준 문장은 `500 rows retrieved starting from 1 in 350 ms (execution: 9 ms, fetching: 341 ms)`처럼 실행과 가져오기 시간을 나눠 쓴다. 스크립트는 쪽 크기를 넘은 결과 뒤에도 연결이 남아 있으면 다음 문장을 실행한다. 한 행 결과는 `1 row ▾`로 쓴다. `Connected` 시각은 그 연결로 처음 실행한 문장의 시작 시각이다. 설치본에서 Connected 한 번, 시간 나눔, 긴 결과 뒤 다음 실행, `1 row ▾`를 확인했다. 자세한 내용은 [desktop-01890-output-connected.md](desktop-01890-output-connected.md).

2026-12-11 **Desktop 0.188.0 한 쪽보다 긴 결과 개발 릴리즈.** 500행보다 긴 쿼리 결과를 받은 뒤에도 원본 DataGrip처럼 콘솔 연결과 트랜잭션을 그대로 둔다. 쪽 뒤의 행은 읽어서 버리고 수만 세어, 떠 있는 페이지 막대의 `of 501+`(Count Rows)를 누르면 `of 1,200`처럼 전체 수가 된다. 쪽 뒤로 100,000행이 넘게 남으면 전처럼 연결을 닫는다. 확인 창은 운영체제 메시지 상자 대신 원본처럼 앱 창 안에 그린다. Output 창에서 Clear All 뒤 포커스가 창에 남고, 제목 줄의 골라진 탭에 채운 배경과 테두리가 보인다. Next Page로 500번째 행 뒤를 가져오지는 못한다. 설치본에서 1,000행 결과, Count Rows의 `of 1,000`, 다시 연결하지 않는 다음 실행, 앱 안 확인 창, 골라진 탭, Clear All 뒤 포커스를 확인했다. 자세한 내용은 [desktop-01880-result-past-page.md](desktop-01880-result-past-page.md).

2026-12-11 **Desktop 0.187.0 Statements 팝업 개발 릴리즈.** SQL 콘솔에서 Ctrl+Enter를 누를 때 하위 쿼리가 있는 문장은 캐럿이 하위 쿼리 괄호 안에 있을 때만 원본 DataGrip처럼 캐럿 아래에 Statements 목록을 띄운다. 목록은 캐럿 둘레의 UNION 가지, 하위 쿼리, 문장 전체 순서이고 문장 전체가 골라져 있다. 위아래 키와 Enter, 클릭으로 실행하고 Escape로 닫으며, 고른 줄의 범위를 편집기에 표시한다. Customize는 Query Execution의 Execute 설정을 연다. 전에는 캐럿이 문장 끝에 있어도 운영체제 확인 창을 띄워 WITH 쿼리가 멈춘 것처럼 보였다. 설치본에서 문장 끝 실행, 팝업 배치와 목록, 위 키, Escape, 고른 하위 쿼리 실행, Customize를 눌러 확인했다. 자세한 내용은 [desktop-01870-statement-chooser.md](desktop-01870-statement-chooser.md).

2026-12-11 **Desktop 0.186.0 Output 창 개발 릴리즈.** Database Output의 Output 창에 원본 DataGrip의 도구 막대를 넣었다. 위쪽은 Tx(Transaction Mode 팝업으로 고른 클라이언트 콘솔의 Auto와 Manual을 바꾼다), Cancel Running Statements, Restore Default Layout이고, 기록 오른쪽 끝에 Soft-Wrap, Scroll to End, Print…, Clear All이 세로로 있다. 기록은 고정폭 글꼴로 `[2026-12-11 10:27:09:042] fixture> SELECT …`와 `[2026-12-11 10:27:09:392] 500 rows retrieved starting from 1 in 350 ms` 줄로 쓰고, 시각 표시는 원본처럼 기본으로 켠다. 빈 기록의 안내 문장은 없앴다. 0.185.0 설치본에서 찾은 Last Page 뒤 포커스와 막대를 옮긴 직후 닫히는 ⋮ 팝업도 고쳤다. Print…는 비활성이고 `Connected` 줄과 실행·가져오기 시간 나눔은 없다. 설치본에서 배치, 기록 줄, Soft-Wrap, Restore Default Layout, Tx의 Auto와 Manual 전환, Scroll to End, Clear All을 눌러 확인했다. 자세한 내용은 [desktop-01860-output-pane.md](desktop-01860-output-pane.md)에 있다.

2026-12-11 **Desktop 0.185.0 쿼리 결과 페이지 막대 개발 릴리즈.** Database Output 쿼리 결과의 Disable Paging 단추와 `Page 1 of 1 · N captured rows` 줄을 원본 DataGrip의 떠 있는 페이지 막대(First Page, Previous Page, `1-500 ▾`, `of 501+`, Next Page, Last Page, ⋮)로 바꿨다. 한 쪽에 다 들어가면 `N rows ▾`와 ⋮만 보인다. 쪽 크기 팝업은 Page Size, 10, 100, 250, 500 Default, 1,000, All, Custom…, Set as Default이고, 기본 쪽 크기는 설정의 Page size(500)를 따른다. ⋮은 Move This Paging To Left, Right, Editor Toolbar다. 편집할 수 없는 결과에서는 원본처럼 Add Row부터 Submit까지, Tx, DDL이 도구 막대에서 빠진다. 0.184.0 설치본에서 찾은 Open Client in Editor 순서도 고쳤다. Count Rows, 500행 넘는 쪽 가져오기, 쿼리 결과의 Reload Page는 아직 없다. 설치본에서 1,024행 결과의 막대, 쪽 크기 팝업, 100행 쪽 이동, Set as Default, ⋮ 자리 옮기기를 눌러 확인했다. 500행을 넘는 결과가 콘솔 세션을 닫는 것과 WITH RECURSIVE 쿼리가 Output에 아무것도 남기지 않는 것도 찾았다. 자세한 내용은 [desktop-01850-output-paging.md](desktop-01850-output-paging.md)에 있다.

2026-12-11 **Desktop 0.184.0 Database Output 제목 줄 개발 릴리즈.** 결과 탭을 원본 DataGrip처럼 Output 바로 옆 같은 줄로 옮기고 Result 단추를 없앴다. 결과 탭을 누르면 Output 대신 그 결과가 보이고, Query Plan은 계획이 있을 때만 탭 뒤에 보인다. Session client 선택 상자는 오른쪽 끝의 `클라이언트 이름 N ms ▾` 단추로 바꿨고, 누르면 소스별 클라이언트 목록과 Manage sessions…가 나온다. 원본에 없는 All clients는 뺐다. Select Next Tab, Select Previous Tab, Show List of Tabs와 Alt+←/→/↓는 원본처럼 Output도 탭으로 친다. 0.183.0 설치본에서 찾은 Open Data Views Settings… 페이지(이제 Data Editor and Viewer), » 뒤 포커스, 좁은 패널의 빈 자리도 고쳤다. 원본 Options 메뉴의 Close All, Group Tabs와 떠 있는 행 수 단추는 아직 없다. 설치본에서 제목 줄, Output과 결과 탭 전환, 클라이언트 목록과 Manage sessions…, Alt+←/→/↓, 탭 하나일 때의 탭 메뉴, » 포커스, Data Editor and Viewer 설정 페이지를 눌러 확인했고, 그때 찾은 Open Client in Editor 순서는 0.185.0에서 고쳤다. 자세한 내용은 [desktop-01840-output-title-row.md](desktop-01840-output-title-row.md)에 있다.

2026-12-11 **Desktop 0.183.0 Database Output 결과 도구 막대 개발 릴리즈.** 쿼리 결과 위의 글자 단추 머리글 줄을 원본 DataGrip 순서의 한 줄 아이콘 도구 막대(Switch to Table, Switch to Chart, Reload Page, Table Result Auto Refresh, Cancel Running Statements, Add Row, Delete Row, Revert Selected, Preview Pending Changes, Submit, Tx, DDL, Pin Tab, Find on Current Page, Table Result Local Filter, Record View, Table Coloring Options, Show Geo Viewer, 오른쪽에 SQL, Open in Editor Tab, CSV ▾, Export Data…, Copy to Database…, Compare Data, Manage Columns…, View as, Show Options Menu)로 바꿨다. View as, Show Options Menu, Auto Refresh, Coloring 팝업은 원본 행을 따르고, Coloring의 Sequential과 Diverging은 숫자 셀을 칠한다. 결과 탭에 ×와 원본 탭 메뉴(Rename Tab, Close Tab, Close All Tabs, Close Other Tabs, Pin Tab, Select Next/Previous Tab, Show List of Tabs)와 Ctrl+Shift+F4, Alt+←/→/↓를 넣었다. 좁은 패널에서는 넘친 동작이 » 메뉴로 간다. 결과 탭이 제목 줄에 없는 것, 떠 있는 행 수 단추, 읽기 전용 결과의 Reload Page는 아직 원본과 다르다. 설치본에서 도구 막대, »와 More actions, View as, Show Options Menu, Coloring, 탭 메뉴, Alt+←/→/↓, ×, CSV ▾, Export Data…를 눌러 확인했고, 그때 찾은 설정 페이지, 포커스, 좁은 패널, 탭 메뉴 차이는 0.184.0에서 고쳤다. 자세한 내용은 [desktop-01830-output-toolbar.md](desktop-01830-output-toolbar.md)에 있다.

2026-12-11 **Desktop 0.182.0 Export Data 대화창 개발 릴리즈.** 결과의 Export Data… 단추가 원본과 같은 Export Data 대화창을 연다. 왼쪽에 Source, 원본 순서 19행의 Extractor, 추출기별 옵션(Transpose, Add column header, Add row header), Output file과 Browse…가 있고, 오른쪽 미리보기가 옵션을 바꿀 때마다 바뀐다. Export to File은 적은 경로에 쓰고, Copy to Clipboard는 고른 형식으로 결과 전체를 복사한다. CSV, TSV 등은 원본처럼 기본으로 머리글 행 없이 값만 쓰고 Markdown 구분선은 `:---`이다. 0.181.0 설치본에서 찾은 새 행 되돌린 뒤 포커스, WHERE의 불필요한 `ESCAPE '='`, 표 탭의 Ctrl+Shift+Enter(옆 Record 탭)도 고쳤다. 일부 추출기와 옵션, 홍보 띠, Help는 없거나 비활성이다. 설치본에서 대화창 열기, 미리보기와 옵션, 키보드로 추출기 바꾸기, Export to File, Excel 안내, Escape, 표 탭의 Ctrl+Shift+Enter, NOT LIKE의 WHERE 문구, 복제 행을 되돌린 뒤 포커스를 확인했다. 좁은 Database Output에서는 대화창이 패널 크기로 줄어든다. 자세한 내용은 [desktop-01820-export-data.md](desktop-01820-export-data.md)에 있다.

2026-12-11 **Desktop 0.181.0 결과 표 셀 메뉴 개발 릴리즈.** 결과 표 셀의 오른쪽 클릭 메뉴를 원본 DataGrip과 같은 22행·8묶음·키 표시로 바꿨다. Set SQL Expression, Go To, Filter by는 행 옆에 따로 열리는 하위 메뉴이고, Filter by는 원본의 `IS NULL`·`=`·`<>`·`>`·`<`·`LIKE`·`NOT LIKE` 행과 WHERE 칸에 조건을 넣는 `...` 행을 가진다. Change Data Extractor는 원본 순서의 Data Extractors 팝업을 열고, 고른 추출기(CSV, TSV, Pipe-separated, Semicolon-separated, JSON, Markdown)로 Export Table to Clipboard가 결과 전체를 복사한다. Clone Row(Ctrl+D), Copy Aggregation Result(Ctrl+Shift+C), Local Filter By Cell Value, Show Aggregate View, Show Record View(Ctrl+Shift+Enter), Open in Value Editor(Shift+Enter)를 더했다. 원본에 없는 Copy Row와 View Record는 메뉴에서 뺐다. Set Highlighting Language…, Load File…, Navigation Bar와 일부 추출기는 비활성이다. 설치본의 쿼리 결과와 F4 표 편집기에서 메뉴 행, Go To·Filter by 하위 메뉴, Data Extractors 선택, Clone Row·Ctrl+D와 되돌리기, NOT LIKE 필터와 `...` 채우기, Local Filter By Cell Value, Show Aggregate View, Shift+Enter를 확인했다. 되돌린 뒤 포커스, WHERE의 ESCAPE 표시, Ctrl+Shift+Enter는 원본과 달라 0.182.0에서 고친다. 자세한 내용은 [desktop-01810-cell-menu.md](desktop-01810-cell-menu.md)에 있다.

2026-12-11 **Desktop 0.180.0 결과 표 하위 메뉴·포커스 수정 개발 릴리즈.** 0.179.0 설치본에서 찾은 결함을 고쳤다. 좁은 패널에서 Change Display Type 하위 메뉴가 행 이름을 가리지 않고, 표시 형식을 고른 뒤에도 메뉴가 부모 행을 보인다. 머리글 경계를 두 번 눌러도 글자가 선택되지 않는다. 결과 창이 포커스를 받았는데 안에 포커스 받은 요소가 없으면 마지막 표 셀로 간다. 설치본의 좁은 Database Output에서 하위 메뉴 위치, 마우스 선택 뒤 메뉴 스크롤, 경계 두 번 누름, 최대화 상태에서 Save As… 취소 뒤 포커스를 확인했다. [바뀐 점과 남은 차이](desktop-01800-grid-popup-fixes.md)

2026-12-11 **Desktop 0.179.0 결과 표 Change Display Type 개발 릴리즈.** 정수 열의 머리글 메뉴 맨 아래에 원본과 같은 Change Display Type 하위 메뉴(Number, Timestamp (Seconds), Timestamp (Milliseconds), Timestamp (Microseconds))를 넣었다. 고른 단위로 값을 UTC 날짜와 시간으로 보인다. 머리글 오른쪽 경계를 끌어 열 너비를 바꾸고, 두 번 누르면 값에 맞춘다. 0.178.0 설치본에서 찾은 결함(낮은 패널에서 메뉴가 잘림, 메뉴 행·ORDER BY 뒤 포커스, Database Output 최대화 상태에서 창을 닫은 뒤 포커스)을 고쳤다. 설치본에서 MySQL 쿼리 결과와 F4 표 편집기의 하위 메뉴, 마우스·키보드 선택, 타임스탬프 값, 경계 끌기와 맞춤, 포커스를 확인했다. 좁은 패널에서 하위 메뉴가 메뉴를 덮는 결함과 경계를 두 번 누르면 글자가 선택되는 결함은 다음 릴리즈에서 고친다. [바뀐 점과 남은 차이](desktop-01790-display-type.md)

2026-12-11 **Desktop 0.178.0 결과 표 열 머리글 메뉴 개발 릴리즈.** DataGrip 결과 표의 열 머리글 메뉴를 원본과 같은 행·순서·조건(Copy Column Name, Select Column, Pin, Hide, Manage Columns…, ORDER BY, Add to ORDER BY, Set Local Filter, Clear Sorting)으로 맞췄다. 쿼리 결과도 표 안에서 정렬하고, Alt+Shift+Up/Down, Ctrl+Alt+Shift+Backspace, Ctrl+W(Select Column)가 원본처럼 동작한다. 입력 칸이 둘 이상인 창에서 Enter가 OK를 누르고, 메뉴로 연 창을 닫으면 편집기로 돌아간다. 설치본에서 MySQL 쿼리 결과와 F4 표 편집기의 메뉴, 정렬 키, Select Column, Set Local Filter, Copy Class Enter를 확인했다. 패널이 낮으면 메뉴 아래쪽이 잘리는 결함과 메뉴·ORDER BY 뒤 포커스 결함은 다음 릴리즈에서 고친다. [바뀐 점과 남은 차이](desktop-01780-grid-header-menu.md)

2026-12-11 **Desktop 0.177.0 IntelliJ IDEA F5 Copy Class 개발 릴리즈.** IntelliJ IDEA 모드에서 F5와 Refactor > Copy Class…가 Java 클래스는 원본과 같은 Copy Class 창(New name, Destination package, Open in editor)을, 다른 파일은 Copy 창을 연다. OK는 새 이름과 패키지로 클래스를 복사한다. Copy 창들의 아래 줄을 원본처럼 ?, Open in editor, OK, Cancel로 맞췄다. 0.176.0 설치본에서 찾은 DataGrip File > Save As…, Download JDK 창, 포커스, 엔진 압축 풀기 결함도 고쳤다. 설치본에서 F5, Refactor > Copy Class…, OK로 실제 복사, Project 도구 창 F5, DataGrip Save As…를 확인했다. 입력 칸에서 Enter가 OK를 누르지 않는 결함은 다음 릴리즈에서 고친다. [바뀐 점과 남은 차이](desktop-01770-copy-class.md)

2026-12-11 **Desktop 0.176.0 Project JDK 배너 개발 릴리즈.** JDK가 없는 Java 프로젝트에서 Java Setup 탭이 저절로 열리지 않고, 원본 IntelliJ IDEA처럼 Java 파일 위에 "Project JDK is not defined" 배너가 보인다. Setup SDK는 찾은 JDK, Download JDK…, Add JDK from disk… 팝업을 연다. JDK만 있고 언어 엔진이 없으면 같은 자리에 Install 링크가 보인다. 메뉴 막대 행이 클릭 이벤트를 명령 인자로 넘기지 않게 했고, 소문자 드라이브 글자와 Reformat File 창을 취소한 뒤의 포커스를 고쳤다. 설치본에서 배너, Setup SDK 팝업, Download JDK 창, Add JDK from disk… 폴더 창과 Download로 엔진 설치까지 확인했다. DataGrip File > Save As…는 여전히 Code OSS Save As 창을 열어 다음 릴리즈에서 고친다. [바뀐 점과 남은 차이](desktop-01760-project-jdk.md)

2026-12-11 **Desktop 0.175.0 Reformat File, File Path, Copy 개발 릴리즈.** Ctrl+Alt+Shift+L이 원본과 같은 Scope·Options 구성의 Reformat File 창을, Ctrl+Alt+F12가 파일과 그 위 폴더를 고르는 Show in Explorer 팝업을 연다. DataGrip 모드 F5와 Ctrl+Shift+S는 원본처럼 Copy 창을 연다. 0.174.0에서 Maven 단추가 보이지 않던 결함도 고쳤다. 설치본에서 Maven 단추, 세 키와 Code > Reformat File…, Files의 F5가 원본처럼 열렸고, DataGrip File > Save As… 메뉴 행은 열리지 않아 다음 릴리즈에서 고친다. [바뀐 점과 남은 차이](desktop-01750-file-actions.md)

2026-12-11 **Desktop 0.174.0 IntelliJ IDEA 도구 창 막대 개발 릴리즈.** Java 모드 도구 창 막대가 원본 IntelliJ IDEA처럼 왼쪽 아래에 Services, Terminal, Problems, Version Control을 보인다. Run, Debug, Find, Documentation, Git Log는 처음 연 뒤에 막대에 붙고 프로젝트별로 기억한다. Commit은 Git 저장소가 있을 때, Maven·Gradle은 그 빌드 파일이 있을 때만 보인다. 빌드 단추는 막대에서 빠지고 툴바와 Build 메뉴에 남는다. 설치본에서 Alt+4로 연 Run이 막대에 붙고 창을 다시 불러와도 남았다. pom.xml이 있는 프로젝트에서 Maven 단추가 보이지 않는 결함이 있어 0.175.0에서 고친다. [바뀐 점과 남은 차이](desktop-01740-tool-window-bar.md)

2026-12-11 **Desktop 0.173.0 상태 표시줄과 Notifications 도구 창 개발 릴리즈.** View > Appearance > Status Bar Widgets와 상태 표시줄 오른쪽 클릭 메뉴가 원본 목록(Status Text, Navigation Bar, Line:Column Number, Line Separator, File Encoding, Indentation, Read-Only Attribute 등)을 보인다. 오른쪽 위젯은 원본처럼 줄:열, 줄 구분자, 인코딩, 들여쓰기, 읽기 전용 자물쇠 순서이고, 자물쇠를 누르면 파일의 읽기 전용 속성이 바뀐다. 원본에 없는 Problems 개수와 언어 이름은 보이지 않는다. IntelliJ IDEA 모드는 알림을 오른쪽 도구 창 막대의 Notifications 도구 창으로 연다. 오른쪽 도구 창 막대 옆 도구 창의 머리글도 막대 앞에서 끝난다. 설치본에서 상태 표시줄 오른쪽 클릭 메뉴가 원본 화면 기록과 같은 순서로 열리고, 위젯 끄고 켜기와 자물쇠의 읽기 전용 속성 바꾸기가 동작했다. 도구 창 메뉴는 62/62 메뉴, 395/395 행이 원본 순서와 같다. [바뀐 점과 남은 차이](desktop-01730-status-bar.md)

2026-12-10 **Desktop 0.172.0 원본 키 연결과 도구 창 머리글 개발 릴리즈.** 원본 키맵에 있지만 아무 일도 하지 않던 키 가운데 Code OSS에 같은 동작이 있는 키를 잇는다: Ctrl+NumPad * 1–5 단계 펼치기, Alt+Shift+\ 인라인 제안, Alt+Shift+]·[ Emmet 편집 지점, Ctrl+Shift+` 브랜치, 찾기 막대의 Ctrl+Alt+E, 터미널의 Ctrl+Shift+F4, Type Info의 Ctrl+Shift+P, DataGrip의 Ctrl+Alt+]·[ 프로젝트 창 이동 등. 원본 키 가운데 명령에 닿는 키가 IntelliJ IDEA 278→309/393, DataGrip 274→303/390이 됐다. 결과 표의 Ctrl+Alt+Shift+M은 Value Editor를 연다. 오른쪽·아래쪽 도구 창 머리글은 Code OSS 탭 줄 대신 도구 창 이름만 보인다. 설치본에서 새 키(단계 펼치기, Ctrl+Alt+E, Ctrl+J, 터미널 Ctrl+Shift+F4)를 눌러 확인했고, 메인 메뉴 단축키는 196/196, 오른쪽 클릭 메뉴 단축키는 IntelliJ IDEA 109/109, DataGrip 95/95가 같다. 오른쪽 도구 창 막대 옆 도구 창은 내용만 막대 앞까지 줄고 머리글은 여전히 막대 밑에 있어, Structure·Maven의 Options가 가렸다. 0.173.0에서 고친다. [바뀐 점과 남은 차이](desktop-01720-original-keys.md) · [0.172.0 릴리즈](https://github.com/Fenrindale/Rocketbrain/releases/tag/desktop-v0.172.0)

2026-12-10 **Desktop 0.171.0 도구 창 메뉴와 단축키 표기 개발 릴리즈.** 메뉴와 툴팁의 단축키를 원본처럼 Ctrl+Alt+Shift 순서와 Delete, Left, NumPad + 같은 이름으로 쓴다. Structure, Problems, Terminal, Version Control, Services, Notifications, Maven과 DataGrip Files의 머리글·Options 메뉴가 원본 기록의 행 순서를 따르고, Terminal 행과 Structure의 Expand All·Collapse All이 동작한다. Resize는 기록한 모든 도구 창에 있고, Show List of Views는 Group Tabs가 켜져 있어도 보기 목록을 연다. 원본에 단축키가 없는 메뉴 행은 키를 보이지 않는다. 설치본에서 메인 메뉴 단축키는 196/197, 오른쪽 클릭 메뉴 단축키는 Java 109/109, Database 95/95가 원본과 같았고, Terminal의 Split Right·Close Tab과 Maximize Tool Window, Show List of Views를 눌러 확인했다. 오른쪽 도구 창이 도구 창 막대에 가려지는 결함을 찾았다. [바뀐 점과 남은 차이](desktop-01710-tool-windows-and-key-labels.md) · [0.171.0 릴리즈](https://github.com/Fenrindale/Rocketbrain/releases/tag/desktop-v0.171.0)

2026-12-10 **Desktop 0.170.0 메뉴 단축키 개발 릴리즈.** 메인 메뉴와 오른쪽 클릭 메뉴가 원본이 보여 주는 단축키를 보여 준다. 접기의 Collapse와 Fold Code Block처럼 같은 동작을 하는 두 행도 각자의 키를 보여 준다. 도구 창 머리글과 Options 메뉴에 원본의 단축키가 생겼고, Project 창의 Select Next Tab, Select Previous Tab, Show List of Views와 도구 창 단추의 Show Tool Window Names가 동작한다. Project 창 Behavior, Appearance, Sort By 하위 메뉴는 원본의 행 순서와 구분선을 따르고, 거터 메뉴에서 Code OSS의 중단점 추가 행을 뺐다. 설치본에서 도구 창·거터 메뉴는 Java 123/123행, Database 59/59행이 원본 순서와 같았고, 오른쪽 클릭 메뉴 단축키는 Java 88/108, Database 73/95가 같았다. 나머지는 대부분 표기만 다르다. [바뀐 점과 남은 차이](desktop-01700-menu-shortcuts.md) · [0.170.0 릴리즈](https://github.com/Fenrindale/Rocketbrain/releases/tag/desktop-v0.170.0)

2026-12-10 **Desktop 0.169.0 거터와 도구 창 메뉴 개발 릴리즈.** 편집기 줄 번호 거터, 탭 바의 빈 곳, 도구 창 단추, 도구 창 머리글과 Options 메뉴를 원본 기록대로 바꿨다. 거터는 두 원본처럼 북마크, Soft-Wrap, Appearance 행을 보여 주고, 탭 바의 빈 곳은 원본처럼 메뉴가 없다. Java 모드 도구 창 단추는 Hide, Move to, Show Tool Window Names만 보여 준다. Project 창과 Database Explorer의 머리글과 Options 메뉴는 원본 순서와 구분선을 따르고, Move to는 원본의 여섯 자리를 보여 준다. 설치본에서 Java 모드 19개 메뉴 중 13개, Database 모드 11개 중 10개가 원본과 같은 순서였고, 거터의 Add Bookmark와 Soft-Wrap, 도구 창 단추의 Move to와 Hide를 눌러 확인했다. [바뀐 점과 남은 차이](desktop-01690-tool-window-menus.md) · [0.169.0 릴리즈](https://github.com/Fenrindale/Rocketbrain/releases/tag/desktop-v0.169.0)

2026-12-10 **Desktop 0.168.0 컨텍스트 메뉴 개발 릴리즈.** 편집기 본문, 편집기 탭, 트리 두 곳의 오른쪽 클릭 메뉴를 원본 기록의 구조로 바꿨다. Java 모드는 IntelliJ IDEA의 편집기, 탭, Project 창 파일과 폴더 메뉴를, Database 모드는 DataGrip의 편집기, 탭, 데이터 소스, Files 창 파일 메뉴를 같은 순서로 보여 준다. 편집기 메뉴는 글자를 선택한 상태도 원본 기록을 따른다. 원본처럼 쓸 수 없는 행은 숨기지 않고 비활성으로 보여 준다. 처음 빌드에서 메뉴를 만드는 일이 끝없이 되풀이돼 메뉴가 열리지 않던 결함은 고친 뒤 다시 빌드했다. 0.167.0 설치본에서 찾은 메인 메뉴 결함도 고쳤다. File > Open…이 다시 보이고, Compact Mode와 Maximize Editor/Normalize Splits가 원본 이름으로 나온다. 편집기를 열어도 Resize가 남고, Recent Projects는 프로젝트 목록과 Manage Projects…만 보여 준다. Java 편집기를 열면 Navigate > File Structure 같은 행이 켜진다. 설치본에서 Java 모드 오른쪽 클릭 메뉴 35개가 모두 원본과 같은 순서였고, Database 모드는 39개 중 36개였다. [바뀐 점과 남은 차이](desktop-01680-context-menus.md) · [0.168.0 릴리즈](https://github.com/Fenrindale/Rocketbrain/releases/tag/desktop-v0.168.0)

2026-12-10 **Desktop 0.167.0 메인 메뉴 개발 릴리즈.** 메인 메뉴를 원본 기록의 구조로 바꿨다. Java 모드는 IntelliJ IDEA의 12개 메뉴 575행, Database 모드는 DataGrip의 8개 메뉴 344행을 같은 순서로 보여 준다. 편집기를 열었을 때만 나오는 행도 원본과 같은 조건으로 나온다. Database 모드에는 Code, Refactor, Build, Tools 메뉴가 없고, SQL 동작은 DataGrip과 같은 Edit 아래로 옮겼다. Selection, Terminal 같은 Code OSS 메뉴와 원본에 없는 행은 뺐다. Rocketbrain에 아직 없는 기능의 행은 비활성으로 남겼다. 설치본에서 두 모드의 메뉴를 원본과 같은 방법으로 열어 보니 Java 모드 편집기 상태에서 원본 558행 중 507행이 같은 자리에 있었다. 0.165.0은 20행이었다. Java 모드 Edit > Find…, Code > Generate…, Database 모드 File > Data Sources…, Edit > Reformat Code 등을 눌러 동작을 확인했다. File > Open…이 보이지 않는 결함과 이름이 다른 행 몇 개가 남았다. [바뀐 점과 설치본 결과](desktop-01670-main-menu.md) · [0.167.0 릴리즈](https://github.com/Fenrindale/Rocketbrain/releases/tag/desktop-v0.167.0)

2026-12-10 **Desktop 0.166.0 키맵 개발 릴리즈.** 원본 키맵 기록에서 찾은 차이를 고쳤다. IntelliJ IDEA 키 393개 중 278개, DataGrip 키 390개 중 274개가 Rocketbrain에서 명령에 닿는다. 0.165.0은 259개와 250개였다. Database 모드의 Alt+1, Ctrl+N, Ctrl+Shift+E, Ctrl+Alt+Y를 원본처럼 연결했고, 화면 확대는 Shift+Alt+= / -로 옮겨 Ctrl+= / -가 코드 접기로 동작한다. 원본에 없는 Code OSS 키는 Windows 창 닫기 Alt+F4만 남기고 뺐다. 편집을 켠 데이터 탭을 닫았다가 같은 표를 다시 열면 셀을 고칠 수 없던 결함과, 사용자 이름이 없는 DataGrip 프로젝트 데이터 소스를 건너뛰던 결함도 고쳤다. 설치본에서 바꾼 키를 두 모드로 눌렀고, Ctrl+Alt+J만 템플릿이 없어 아무것도 열리지 않았다. MariaDB 데이터 탭은 닫았다 다시 연 뒤에도 셀을 고쳐 커밋했다. [키와 설치본 결과](desktop-01660-keymap.md) · [0.166.0 릴리즈](https://github.com/Fenrindale/Rocketbrain/releases/tag/desktop-v0.166.0)

2026-12-10 **Desktop 0.165.0 개발 릴리즈.** Data Sources and Drivers의 Test Connection을 설정 영역 하단으로 옮겼다. 연결이 실패하면 버튼 위에 오류 원인과 후속 동작이 담긴 팝업이 열린다. Windows 설치본에서 서버를 끈 MariaDB 데이터 소스로 Test Connection을 눌렀다. 팝업 크기 316×166px과 버튼과의 간격 9px은 원본과 같았다. Specify Version을 누르면 가운데에 Database Version 창이 열린다. 서버를 켜고 다시 누르면 오류 표시가 사라지지만 원본의 Succeeded 팝업은 아직 없다. Copy·Search Error·Troubleshooting의 원본 결과도 대조하지 못했다. [위치와 검증 범위](datagrip-connection-test-feedback.md) · [0.165.0 릴리즈](https://github.com/Fenrindale/Rocketbrain/releases/tag/desktop-v0.165.0)

Database 모드를 다시 열어도 왼쪽에 Database Explorer가 온다. 오른쪽 Files 헤더의 여섯 버튼은 원본과 같은 순서와 간격이다. 설치본에서 MySQL·MariaDB 콘솔의 Ctrl+클릭으로 DDL을 열고, 표 버튼과 F4로 연 데이터 탭에서 셀을 고쳐 커밋했다. 커밋한 데이터 탭을 닫았다가 같은 표를 다시 열면 셀이 편집되지 않는다. 0.163.0부터 있던 결함으로 다음 버전에서 고친다. [설치본 결과](desktop-01640-data-editor.md)

같은 릴리즈에서 Maven 가져오기용 JDK 설정이 Gradle·일반 Java 프로젝트의 언어 서버 시작을 막던 오류도 고쳤다. 엔진 JDK 25로 공개 Gradle 9.1.0 표본을 열어 프로젝트 JDK 21과 25에서 첫 정의 요청이 다른 모듈의 선언을 가리키는지 확인했다. 프로젝트 JDK 17은 소스 전용 모델에서 같은 선언 이동을 확인했다. Maven 프로젝트를 추가하거나 다시 가져올 때 설정에 오류가 있으면 실행 중인 Java 세션을 유지한다. 설치본에서 선언 이동을 직접 누르는 검사는 남아 있다. [Java 프로젝트와 선언 이동 검증 범위](product-parity-baseline.md)

**Desktop 0.164.0 후보.** Windows 설치본에서 오른쪽 Files를 숨겼다가 상단 폴더 버튼으로 복원했다. Database 모드 재시작 시 왼쪽에 일반 파일 탐색기가 표시되는 결함을 확인했다. MariaDB 콘솔의 Ctrl+클릭은 DDL로 이동했지만 정의 위의 표 버튼으로 연 데이터 탭은 오류와 함께 닫혔다. MySQL·MariaDB 단순 테이블의 DDL 표시와 도구 행의 버튼 간격을 원본 관찰에 맞췄다. Spring Boot 프로젝트의 생성 시각 때문에 저장이 거부되던 오류를 수정했고, 두 DB에서 커밋 전후 값을 확인했다. Windows 자동 검사는 4,269개가 통과했다. Explorer의 테이블 행 버튼으로는 두 행을 읽었다. DDL 경로의 편집·커밋과 재시작 배치를 새 설치본에서 재검사한다. 216행 중 구현 178, 부분 21, 미구현 6, 호스트 제공 11이다. [구현과 검증 범위](desktop-01640-data-editor.md) · [PR #69](https://github.com/Fenrindale/Rocketbrain/pull/69)

2026-12-08 **Desktop 0.163.0 테이블 정의 이동 개발 릴리즈**: 공개 MariaDB 표본의 미실행 SQL에서 Ctrl+클릭으로 `departments (DDL)` 탭을 열고, 새로고침과 테이블 버튼을 실제 설치본에서 눌렀다. 테이블 버튼은 실제 두 행을 별도 읽기 전용 그리드에 표시했다. 같은 릴리즈 설치 파일에서 공개 Maven 프로젝트의 Java 메서드 Ctrl+클릭도 선언으로 이동했다. 원본 DataGrip의 정리된 DDL 본문·편집 가능한 Data Editor·오른쪽 Files 배치는 아직 다르다. 원본 동일 조건 P0 화면 수락은 **0/322**, 216행은 **구현 178·부분 21·미구현 6·호스트 제공 11**이다. [0.163.0 릴리즈](https://github.com/Fenrindale/Rocketbrain/releases/tag/desktop-v0.163.0) · [설치본 비교 기록](desktop-01630-installed-qa-20261208.md) · [기능표 상태](feature-status.json)

2026-12-08 **Desktop 0.162.0 이름 붙인 배치 개발 릴리즈**: Java·Database의 Project·Run·Explorer 보기 방식과 분리 창 위치를 저장·복원하고 Windows 기본 창 버튼과 상단 모드 버튼의 겹침을 수정했다. 기존 배치 화면 시험 **423/423**, 최신 Alt+1 관련 묶음 **455/455**가 통과했다. r1 설치본의 버튼 겹침은 수락하지 않았다. r2에서는 같은 프로필 재시작 뒤 Database 모드·저장 배치 유지, Java↔Database 버튼 중앙 클릭, Explorer Float 위치 복원과 배치 적용, Java Project의 Float→저장 배치 적용을 직접 확인했다. r2의 Alt+1 전후 캡처 재확인과 최종 r3 설치본 직접 입력에서도 숨겨진 Project 트리가 다시 열렸고, r3의 Java→Database→Java 버튼 클릭도 창 최소화 없이 각 화면을 표시했다. [0.162.0 릴리즈](https://github.com/Fenrindale/Rocketbrain/releases/tag/desktop-v0.162.0)를 게시했으나 IntelliJ·DataGrip 원본 동일 입력 대조는 **0/322**로 남겨 두며 216행 **구현 178·부분 21·미구현 6·호스트 제공 11**은 변하지 않는다. [검증 기록](desktop-01620-candidate-20261208.md) · [기능표 상태](feature-status.json)

2026-12-08 **Desktop 0.161.0 SQL 스키마·정의 이동 개발 릴리즈**: 관리형 MySQL·MariaDB SQL 콘솔의 계정에 보이는 스키마 선택과 프로필 서버의 테이블·뷰·컬럼·루틴 DDL 이동을 연결했다. 소유 두 서버의 실서버 회귀는 **3/3**과 **2/2**, MySQL 서비스 시험은 **30/30** 통과했다. 최종 후보 오프라인 시험은 **4,313 통과·0 실패·331 건너뜀**, 게시 파일 감사는 **5,199개 통과**했다. 최종 격리 설치본에서 소유 MariaDB 콘솔의 Ctrl 호버, Ctrl+클릭과 Ctrl+B를 직접 입력해 `departments`의 읽기 전용 `CREATE TABLE` 탭이 열리는 것을 확인했다. 큰 스키마 목록, 비내성 스키마의 Introspect·실행 계획과 원본 DDL 화면의 표시 비교는 남아 있다. [0.161.0 릴리즈](https://github.com/Fenrindale/Rocketbrain/releases/tag/desktop-v0.161.0)를 게시했으며 P0 동일 조건 수락 **0/322**, 216행 **구현 178·부분 21·미구현 6·호스트 제공 11**을 유지한다. [검증 기록](desktop-01610-candidate-20261208.md) · [기능표 상태](feature-status.json)

2026-12-08 **Desktop 0.160.0 관리형 SQL 해석 모드 개발 릴리즈**: DataGrip의 Playground·Script 해석 모드를 제한된 MySQL·MariaDB 관리형 SQL 구문에 연결했다. Playground는 시작 스키마를, Script는 앞선 완전한 `USE`의 스키마를 객체 완성·호버·문서 내 정의에 적용한다. 실행 범위는 바꾸지 않는다. 통합 소스 회귀 시험 **491/491**과 MySQL·MariaDB 실서버 시험 **3/3**이 통과했다. 첫 격리 설치본에서 MariaDB 연결, 별도 Parameters 창, 스키마 선택, 실측 Query Plan 표, 모드 메뉴 전환을 직접 눌렀다. 상단 연결 해제가 전용 세션을 닫지 않는 차이를 고쳐 두 번째 격리 설치본의 **More Actions → Deactivate Data Source**로 전용 세션 종료와 프로필 저장을 확인했다. 시험 프로필·서버·자격 증명을 정리했고 원본 DataGrip의 읽기 전용 시험 초안도 지우고 저장했다. [0.160.0 릴리즈](https://github.com/Fenrindale/Rocketbrain/releases/tag/desktop-v0.160.0)를 게시했으며 P0 동일 조건 수락 **0/322**, 216행 **구현 178·부분 21·미구현 6·호스트 제공 11**을 유지한다. [검증 기록](desktop-01600-candidate-20261208.md) · [기능표 상태](feature-status.json)

2026-12-08 **Desktop 0.159.0 SQL 콘솔 화면 후보**: 원본 관찰에 맞춰 Parameters를 별도 440×134 보조 창으로 옮기고 Settings의 중첩 Escape, Script·Playground 메뉴, 오른쪽 콘솔 스키마 선택기, 하단 다섯 열 Query Plan 표를 소스에 연결했다. 데스크톱 시험 **422/422**, SQL·계획·정적 계약 시험 **84/84**, MySQL·MariaDB 실서버 관리형 콘솔 시험 **3/3**, 게시 파일 검사 실패 **0건**이다. VSIX와 Windows 설치 파일을 만들었다. 첫 격리 설치는 이전 QA 앱 실행 때문에 취소됐고, 화면 사용 허락을 받은 뒤 이를 닫아 설치·해시 대조를 마쳤다. 설치본에서 소유 MariaDB 연결 시험과 전용 SQL 콘솔의 Explain·View Parameters·Playground 진입점까지 직접 확인했다. 새 팝업·스키마·계획 표는 아직 누르지 않았으며 Script·Playground의 객체 해석 의미와 임의 스키마·내성 확대도 남아 있다. P0 동일 조건 수락 **0/322**, 216행 **구현 178·부분 21·미구현 6·호스트 제공 11**을 유지한다. [후보 기록](desktop-01590-candidate-20261208.md) · [기능표 상태](feature-status.json)

2026-12-08 **Desktop 0.158.0 매개변수 재확인·실측 계획 설치 후보**: 원본 DataGrip에서 View Parameters의 OK 뒤 Ctrl+Enter가 저장 값 `42`와 Execute·Close 창을 다시 열고, Execute가 한 행 `42`를 반환하는 흐름을 확인했다. Explain Analyse는 추가 확인 없이 하단 Query Plan을 열었고, Settings 중첩 Escape와 Playground·콘솔 스키마 선택기도 관찰했다. 첫 Rocketbrain QA 설치본의 일반 콘솔→관리형 콘솔 URI 오류를 고쳐 소유 MySQL·MariaDB 회귀 시험 **2/2**를 통과했다. 수정 격리 설치본에서는 같은 콘솔 순서, 값 `42`의 OK→Ctrl+Enter→Execute·Close와 MariaDB 실행 결과, Explain Analyse의 하단 Query Plan을 실제로 눌러 확인했다. 최종 설치 파일·VSIX·설치된 Workbench와 확장 매니페스트 해시가 패키지 기록과 일치한다. Parameters 창과 계획 결과 구성은 원본과 다르고 Playground·오른쪽 스키마 선택기는 남아 있어 P0 동일 조건 화면 수락은 **0/322**다. 216행은 **구현 178·부분 21·미구현 6·호스트 제공 11**로 유지한다. [원본 관찰](desktop-01580-observation-20261208.md) · [설치 후보](desktop-01580-candidate-20261208.md) · [기능표 상태](feature-status.json)

2026-12-08 **Desktop 0.157.0 SQL 매개변수·실행 설정 후보**: 원본 DataGrip의 440×134 Parameters 창과 900×700 Query Execution Settings를 관찰했다. Rocketbrain 관리형 콘솔에 두 도구를 원본 순서로 배치하고 값 편집·일부 Ctrl+Enter 실행 정책·두 서버의 값 바인딩을 연결했다. 격리 설치본에서 약 440×140 내부 Parameters 오버레이의 값 편집·OK와 실제 Ctrl+Enter로 MariaDB 값 `rb_probe_value`와 `42`를 확인했다. 최종 설치본에서 Settings를 연 직후 첫 Escape가 닫혔지만, 정책 선택지를 연 뒤의 Escape·포커스는 원본과 짝지어 수락하지 않았다. 후속 원본 관찰에서 **OK 다음 Ctrl+Enter는 Execute·Close 창을 다시 열고 Execute를 눌러야 실행**됨을 확인했다. Rocketbrain은 Ctrl+Enter가 바로 실행하므로 흐름이 다르다. 최종 설치 파일·내장 VSIX·설치된 Workbench 해시가 일치했다. Desktop 시험 **422/422**, SQL 단위 시험 **37/37**, 소유 MySQL·MariaDB 실서버 시험 **4/4**가 통과했다. P0 동일 조건 화면 수락은 **0/322**다. 216행은 **구현 178·부분 21·미구현 6·호스트 제공 11**로 유지한다. [첫 원본 관찰](desktop-01569-observation-20261208.md) · [추가 원본 관찰](desktop-01580-observation-20261208.md) · [설치 후보](desktop-01570-candidate-20261208.md) · [기능표 상태](feature-status.json)

2026-12-08 **Desktop 0.156.9 관리형 SQL 콘솔 실행 계획 후보**: 원본 DataGrip의 Explain 메뉴, 매개변수 창과 쿼리 실행 설정을 관찰했다. Rocketbrain의 관리형 콘솔에서 Explain Plan을 문서·프로필·세션·연결에 묶었고 도구 순서를 Execute → Explain → History로 고쳤다. 첫 격리 설치본에서 소유 MariaDB의 `SELECT 1` 계획 패널과 Database Output 기록을 직접 확인했다. 순서를 고친 최종 설치본에서도 MariaDB 콘솔의 도구 순서와 Explain 메뉴를 실제로 눌러 확인했으며 Plan 실행 결과 재검사는 남았다. Desktop 시험 **420/420**, 실행 계획 시험 **7/7**, 두 실제 DB의 관리형 콘솔 시험 **3/3**이 통과했다. Parameters·Query Execution Settings와 관리형 Explain Analyse는 남아 있으며 P0 동일 조건 화면 수락은 **0/322**다. 216행은 **구현 178·부분 21·미구현 6·호스트 제공 11**로 유지한다. [원본 관찰](desktop-01569-observation-20261208.md) · [설치 후보](desktop-01569-candidate-20261208.md) · [기능표 상태](feature-status.json)

2026-12-08 **Desktop 0.156.8 SQL 콘솔·Data Sources 후보**: 설치된 DataGrip의 SQL 콘솔 도구줄·Tx 메뉴와 Data Sources 다섯 레일, Go to Driver 왕복을 관찰했다. Rocketbrain 설치본에서 콘솔 탭 아래 Execute·History·In-Editor Results·Tx·Cancel, Tx Auto→Manual→Auto, 선택 MariaDB 소스의 드라이버 이동과 실제 `Ctrl+Alt+Left`·`Ctrl+Alt+Right`·`Escape`를 확인했다. 최종 설치본은 Data Sources 창 진입·Escape와 내장 파일 해시를 재확인했다. 관련 회귀 시험 **486/486**, 두 실제 DB 관리형 콘솔 시험 **2/2**가 통과했다. 원본의 SQL 도구 여섯 개와 Data Sources 세부 흐름은 남아 있고, P0 동일 조건 화면 수락은 **0/322**다. 216행은 **구현 178·부분 21·미구현 6·호스트 제공 11**로 유지한다. [관찰](desktop-01568-observation-20261208.md) · [설치 후보](desktop-01568-candidate-20261208.md) · [기능표 상태](feature-status.json)

2026-12-08 **Desktop 0.156.7 결과 패널·연결 흐름 후보**: 원본 DataGrip과 0.156.7 격리 설치본에서 같은 MariaDB 11.4.8의 1,250행 표를 사용했다. 설치본에서 물리 F4로 표를 열고 `label` 첫 행 선택 후 Record View를 눌러 오른쪽 패널과 남아 있는 그리드·페이지 바를 확인했다. Value는 `row1`, Aggregates는 `ROWS=1·COUNT=1·COLS=1·COUNT_NUMS=0·SUM=0`이었고 X로 닫으면 그리드가 복원됐다. `Custom 120`과 `id=1` 로컬 필터 후 Chart를 눌렀을 때 그리드를 남긴 아래 패널에 현재 페이지 120행이 표시됐다. 원본과 새 설치본에서 MariaDB 소스 복제·Apply 뒤 새 콘솔과 탐색기 스키마가 열린 것을 직접 확인했고, MySQL/MariaDB 실서버 통합 시험 **3/3**도 통과했다. Record·Chart와 Apply의 선택된 흐름을 맞췄지만 전체 P0 동일 조건 수락은 **0/322**다. 216행은 **구현 178·부분 21·미구현 6·호스트 제공 11**로 유지한다. [설치 후보](desktop-01567-candidate-20261208.md) · [기능표 상태](feature-status.json)

2026-12-08 **Desktop 0.156.6 같은 MariaDB 결과 표 대조**: 원본 DataGrip과 Rocketbrain 수정 전 격리 설치본에서 같은 MariaDB 11.4.8의 1,250행 표를 F4로 열었다. 두 화면에서 하단 중앙의 `1-500 of 501+`, 총수 계산 뒤 `1,250`, `All`의 `1,250 rows` 표시와 페이지 버튼 제거, `Custom 120` 뒤 `1-120 of 1,250`을 직접 확인했다. 같은 MariaDB 표의 `id` 열 필터에서는 원본과 설치본 모두 값 1 선택 즉시 한 행만 남고 Escape 후 유지되는 것을 확인했다. 수정 패키지 final2의 설치본에서도 물리 F4로 500행 그리드를 열고 값 1을 눌러 한 행·일치 1건을 다시 확인했으며 물리 Escape 후에도 필터가 유지됐다. All·Custom은 final2에서 다시 누르지 않았다. Record View는 원본에서 그리드를 남긴 오른쪽 측면 패널로, 설치본에서 그리드를 교체하는 전체 영역으로 열렸다. Chart는 로컬 필터 적용 중 두 화면 모두 현재 페이지 120행을 사용했지만 원본은 그리드 아래에 패널을 열고 설치본은 그리드를 교체했다. 설치본의 Find·Local Filter·페이지 바 위치 이동도 직접 눌렀으나 이 도구들의 원본 쌍 결과는 남아 있다. 수정 패키지의 320px 폭 회귀 시험 **1/1**, 결과 시험 **50/50**, 설정 시험 **5/5**와 VSIX·설치본 해시 대조가 통과했다. Record View·Chart 배치와 일부 도구 동작, `All`의 4,999행·4 MiB 한계 때문에 전체 P0 동일 조건 수락은 **0/322**다. 216행은 **구현 178·부분 21·미구현 6·호스트 제공 11**이다. [설치 후보](desktop-01566-candidate-20261208.md) · [기능표 상태](feature-status.json)

2026-12-08 **Desktop 0.156.5 결과 표 행 수·페이지 바**: 원본 DataGrip의 1,250행 시험 표에서 하단 중앙 페이지 바·행 수 계산·All·Custom 120·위치 이동과 열 필터 팝업을 관찰했다. Rocketbrain 격리 설치본에서는 MariaDB 11.4.8의 2행 표를 F4로 열어 같은 위치의 메뉴, Count Rows, 물리 A→Enter의 All, Custom 120, ⋮의 왼쪽 이동을 직접 눌렀다. 실제 MariaDB 1,250행의 All·Custom 전환은 소스 통합 시험으로 확인했다. VSIX·설치 파일·설치된 Workbench 해시가 패키지 기록과 일치한다. All은 4,999행·4 MiB 한계가 있고 1,250행 설치본 화면과 열 필터 쌍 검증은 남아 P0 동일 조건 수락은 **0/322**다. 216행은 **구현 178·부분 21·미구현 6·호스트 제공 11**이다. [설치 후보](desktop-01565-candidate-20261208.md) · [기능표 상태](feature-status.json)

2026-12-08 **Desktop 0.156.4 결과 그리드 배치·실서버 검사**: 원본 DataGrip의 `2 rows` 메뉴에서 `Count Rows`와 페이지 크기 `10·100·250·500 Default·1,000·All·Custom...`를 관찰했다. Rocketbrain 격리 설치본에서는 같은 MariaDB 11.4.8의 두 행을 `F4`로 열고 작업/트랜잭션과 SQL/내보내기 도구를 좌우로 배치한 화면을 확인했다. 보이는 새로고침과 제출 버튼을 직접 눌렀고, F2·Enter 보류 후 별도 서버 연결에서 미변경을, 제출 뒤 반영을 확인해 시험 행을 복원했다. SQL 버튼을 겨냥한 첫 입력은 옆의 복사 버튼을 눌렀고, 실제 SQL 버튼 입력에서 미리보기가 열렸다. VSIX 41파일 검사와 관련 UI 테스트 **12/12**, 설치본 해시 대조가 통과했다. 하단 행 수 메뉴와 여러 도구 동작은 원본과 달라 P0 동일 조건 수락은 **0/322**다. 216행은 **구현 178·부분 21·미구현 6·호스트 제공 11**이다. [설치 후보](desktop-01564-candidate-20261208.md) · [기능표 상태](feature-status.json)

2026-12-08 **Desktop 0.156.3 격리 설치 검사**: 새 프로필의 Database 첫 화면에서 오른쪽 Files 창이 닫힌 것을 확인했다. 상단 Files 버튼의 열기·닫기와 닫힌 상태의 `Alt+4` 열기를 실제로 눌렀다. 별도 Data Sources 창에도 스타일이 적용되고 `Cancel`로 닫혔다. 이전 시험 프로필에서 MariaDB 소스를 다시 연결하고 `F4`로 두 행의 전체 너비 결과 표를 열었다. 이 설치본에서 편집·제출은 다시 검사하지 않았다. `desktop-workbench` 소스 테스트 **417/417**과 설치본 Workbench·내장 확장 매니페스트 해시 검사가 통과했다. 원본의 설정 창 구성과 결과 그리드 배치는 여전히 달라 P0 동일 조건 수락은 **0/322**다. 216행은 **구현 178·부분 21·미구현 6·호스트 제공 11**이다. [설치 후보](desktop-01563-candidate-20261208.md) · [기능표 상태](feature-status.json)

2026-12-08 **DataGrip·Rocketbrain 0.156.2 MariaDB 결과 그리드 비교**: 같은 일회용 MariaDB 11.4.8 서버와 1400×992 창에서 원본과 설치본 각각 탐색기 F4, 셀 더블클릭, Enter 보류, Ctrl+Enter 제출과 독립 서버 조회·시험 행 복원을 확인했다. 설치본의 Data Sources 보조 창은 스타일이 빠진 기본 HTML이고 오른쪽 Files 창이 기본으로 열려 결과 표가 좁다. 원본과 설치본의 프로필·초기 상태도 달라 P0 동일 조건 수락은 **0/322**로 유지한다. 216행은 **구현 178·부분 21·미구현 6·호스트 제공 11**이다. [실측 비교](datagrip-maria-grid-pair-01562-20261208.md) · [기능표 상태](feature-status.json)

2026-12-07 **Desktop 0.156.2·내장 확장 0.305.10 격리 설치 검사**: 공개 Eclipse 메타데이터가 있는 Maven 샘플에서 Java 상태 표시를 눌러 `Project from Existing Sources`를 직접 열었다. 취소 뒤 메타데이터 6개 파일은 그대로였고, Maven 가져오기를 완료한 뒤 실제 Ctrl 호버는 선언 미리보기를, Ctrl+클릭은 `Greeter.java` 4행 19열 이동을 확인했다. 관련 시험 **521/521**, VSIX 41파일·설치본 해시 검사가 통과했다. 대형 Enterprise Gradle 프로젝트의 정의 이동과 원본 동일 조건 비교는 남아 있다. 216행은 **구현 178·부분 21·미구현 6·호스트 제공 11**, P0 동일 조건 수락은 **0/322**다. [설치 후보](desktop-01562-candidate-20261207.md) · [Java 정의 이동](java-ctrl-click-live-01561-20261207.md) · [기능표 상태](feature-status.json)

2026-12-07 **Desktop 0.156.1·내장 확장 0.305.9 격리 설치 검사**: GitHub Enterprise의 기존 자격 증명 사용 복제에서 원본 IntelliJ와 같은 HEAD·추적 Java 파일 5,015개를 확인했다. `Yes`·신뢰 뒤 Gradle Settings와 가져오기 검토를 거쳐 프로젝트 창이 열렸고 관리형 Java 엔진이 준비됐다. Java Projects 트리에 17개 항목이 나타났으나 오류 45개가 표시돼 전체 Gradle 동기화와 첫 정의 이동은 아직 미판정이다. 공개 Java 샘플의 실제 `Ctrl+Shift+E`는 최근 위치 2개·미리보기·이전 파일 열기·편집만 보기 필터를 확인했다. 별도 MySQL 8.4.13·MariaDB 11.4.8 실서버에서 탐색기 F4 → 직접 셀 편집 → Enter 보류 → Ctrl+Enter 제출과 독립 연결 확인·시험 행 복원을 마쳤다. Clone 시험 **67/67**, 최종 Clone·Recent 집중 시험 **31/31**, 키맵 **35/35**, VSIX 41파일과 격리 설치본 해시 검사가 통과했다. 216행은 **구현 178·부분 21·미구현 6·호스트 제공 11**, 동일 조건 P0 수락은 **0/322**다. [설치 후보](desktop-01561-candidate-20261207.md) · [Enterprise 가져오기](enterprise-clone-live-pair-20261207.md) · [DB 그리드 실서버 검사](datagrip-grid-live-01561-20261207.md) · [기능표 상태](feature-status.json)

2026-12-07 **Desktop 0.155.9·내장 확장 0.305.7 격리 설치 검사**: Home `Quick Switch Scheme`의 Theme·View Mode·Zoom 후속 중앙 팝업을 연결했다. 설치본에서 Light 적용과 Dark 복귀, Compact Mode 켜기·끄기, Zoom 110% 적용과 100% 복귀를 직접 확인했다. Workbench·키맵·명령 등록 시험 **446/446**, VSIX 41파일·격리 설치본 해시 검사가 통과했다. 원본 공개 Java 프로젝트에서 채워진 최근 파일·위치 목록을 관찰했지만 Rocketbrain의 해당 목록은 아직 빈 상태만 지원한다. 216행은 **구현 178·부분 21·미구현 6·호스트 제공 11**, 동일 조건 P0 수락은 **0/322**다. [0.155.9 설치 후보](desktop-01559-candidate-20261207.md) · [원본 Home View 관찰](idea-home-view-menu-observation-20261207.md) · [기능표 상태](feature-status.json)

2026-12-07 **Desktop 0.155.8·내장 확장 0.305.6 격리 설치 검사**: Home `Quick Switch Scheme`을 중앙 일곱 항목 팝업으로, `Recent Files`와 `Recent Locations`를 각각 중앙 창으로 연결했다. 설치본에서 메뉴 클릭과 실제 `Ctrl+E`·`Ctrl+Shift+E`·`Escape`를 확인했고, 최종 설치본의 Quick Switch **160×218** 및 Recent Files **500×350** 배치를 다시 측정했다. Workbench·키맵·명령 등록 시험 **445/445**, VSIX 41파일·격리 설치본 해시 검사가 통과했다. 실제 최근 기록과 Quick Switch의 후속 목록은 미완료다. 216행은 **구현 178·부분 21·미구현 6·호스트 제공 11**, 동일 조건 P0 수락은 **0/322**다. [0.155.8 설치 후보](desktop-01558-candidate-20261207.md) · [원본 Home View 관찰](idea-home-view-menu-observation-20261207.md) · [기능표 상태](feature-status.json)

2026-12-07 **Desktop 0.155.7·내장 확장 0.305.5 격리 설치 검사**: 원본 IntelliJ Home `View` 상위 13개와 `Appearance` 13개, `Main Menu`·`Bidi` 하위 메뉴의 위치·순서를 관찰해 Home 전용 메뉴로 배치했다. 설치본에서 네 메뉴와 `Recent Files`·`Quick Switch Scheme`을 직접 열었다. 두 팝업은 원본의 중앙 화면과 달랐고 `Bidi`·조건부 햄버거 설정 등은 비활성이라 기능 완료로 판정하지 않는다. Workbench·키맵·명령 등록 시험 **444/444**, VSIX 41파일·격리 설치본 해시 검사가 통과했다. 216행은 **구현 178·부분 21·미구현 6·호스트 제공 11**, 동일 조건 P0 수락은 **0/322**다. [0.155.7 설치 후보](desktop-01557-candidate-20261207.md) · [원본 Home View 관찰](idea-home-view-menu-observation-20261207.md) · [기능표 상태](feature-status.json)

2026-12-07 **Desktop 0.155.6·내장 확장 0.305.4 격리 설치 검사**: HTML 내보내기에서 줄 번호를 실제 줄 요소에 붙이고, 파일 저장 뒤 브라우저 열기 실패를 알리며, Java 프로젝트의 미지원 Eclipse 변환을 빈 Home 안내와 구별했다. 집중 시험 **3/3**, Workbench·키맵·명령 등록 **443/443**, VSIX 41파일·격리 설치본 해시 검사가 통과했다. 설치본에서 Home `File > Export` 두 행, HTML 설정창의 세 옵션, 취소, 실제 `Ctrl+Alt+Y` 입력을 다시 확인했다. Java 편집기 결과물과 브라우저 실패 알림은 설치본 화면에서 아직 검증하지 않았다. 216행 집계는 **구현 178·부분 21·미구현 6·호스트 제공 11**이고 동일 조건 P0 수락은 **0/322**다. [0.155.6 설치 후보](desktop-01556-candidate-20261207.md) · [기능표 상태](feature-status.json)

2026-12-07 **Desktop 0.155.5·내장 확장 0.305.3 격리 설치 검사**: 원본 IDEA Home의 `File > Export` 두 항목과 HTML·Eclipse 후속 창, `Local History` 네 항목과 프로젝트 기록·최근 변경·라벨 창을 관찰했다. Rocketbrain에는 Export 메뉴와 제한된 HTML 파일·선택 영역 내보내기, Eclipse 안내창, `Reload All from Disk`와 `Ctrl+Alt+Y`를 연결했다. 0.155.4 설치본의 실제 키 입력에서 드러난 서비스 오류를 고친 뒤 0.155.5에서 같은 키, 메뉴, HTML 설정·취소를 직접 다시 눌러 확인했다. `Local History`는 메뉴 배치만 구현했고 후속 동작은 비활성이다. Workbench·키맵·명령 등록 시험 **442/442**, VSIX 41파일·격리 설치본 해시 검사가 통과했다. 216행 집계는 **구현 178·부분 21·미구현 6·호스트 제공 11**이며 원본·설치본 동일 조건 P0 수락은 **0/322**다. 전체 제품 동등성 진행률은 산정하지 않는다. [0.155.5 설치 후보](desktop-01555-candidate-20261207.md) · [Home File 수락 기준](idea-home-file-menu-acceptance-20261207.md) · [기능표 상태](feature-status.json)

2026-12-07 **Desktop 0.155.2·내장 확장 0.305.2 격리 설치 검사**: Home `Navigate` 메뉴 제목 형식을 바로잡고, `Recent Projects` 하위 메뉴의 자동 경로 삽입을 막았다. 원본 Home `File`에서 빠졌던 6개 항목을 순서·묶음에 넣었다. 설치본에서 `File` 최상위 20개 항목, 최근 프로젝트 16개와 `Browse All` 선택기, `Export` 화살표를 직접 눌러 확인했다. `Navigate`는 포인터만 옮겼을 때 하위 메뉴가 열렸다. 원본 `Export`의 두 하위 항목과 HTML 설정창·Eclipse 안내창을 관찰했고, 설치본의 `Export`는 아직 비활성 임시 문구다. `Reload All from Disk`, `Save File as Template`, `Print`, `Power Save Mode`도 이 설치본에서 비활성이다. 집중 시험 **5/5**, Workbench·Java Home **402/402**, VSIX 41파일·격리 설치본 해시 검사가 통과했다. 216행 집계는 **구현 178·부분 20·미구현 6·호스트 제공 12**이고 동일 조건 P0 쌍 수락은 **0/322**다. 전체 제품 동등성 진행률은 산정하지 않는다. [0.155.2 설치 후보](desktop-01552-candidate-20261207.md) · [Home File 수락 기준](idea-home-file-menu-acceptance-20261207.md) · [기능표 상태](feature-status.json)

2026-12-07 **Desktop 0.155.1·내장 확장 0.305.1 격리 설치 검사**: Home `File > Recent Projects`를 실제 하위 메뉴 항목으로 연결하고 개인 프로젝트 이름·경로가 메뉴 명령 ID에 저장되지 않게 했다. 설치본에서 햄버거를 누르자 `File` 메뉴에 최근 경로가 최상위로 펼쳐지지 않았고 `Recent Projects` 화살표가 나타났다. 빈 Home의 Java·Problems 상태도 화면에서 보이지 않았다. 하위 메뉴 내부를 열기 전 다른 창이 전경으로 바뀌어 입력 검사가 중단됐고, 펼친 메뉴줄에는 `Navigate`가 여전히 없었다. 0.155.1 집중 시험 **3/3**, 0.155.0 Workbench·Java Home 상태 **401/401**, VSIX 41파일·격리 설치본 해시 검사가 통과했다. 216행 집계는 **구현 178·부분 20·미구현 6·호스트 제공 12**이며 원본·Rocketbrain 동일 조건 P0 쌍 수락은 **0/322**다. 전체 제품 동등성 진행률은 산정하지 않는다. [0.155.1 설치 후보](desktop-01551-candidate-20261207.md) · [Home File 수락 기준](idea-home-file-menu-acceptance-20261207.md) · [기능표 상태](feature-status.json)

2026-12-07 **Desktop 0.155.0·내장 확장 0.305.0 검사**: 빈 Java Home의 `File` 메뉴를 프로젝트·DataGrip 메뉴와 분리하고, 원본에서 관찰한 순서 중 기존 명령으로 연결할 수 있는 14개 항목과 Home 전용 Main Menu 순서·숨김 설정을 연결했다. 빈 Home의 Java 상태와 Problems 개수도 기본 화면에서 숨겼다. Workbench·Java Home 상태 **401/401**, 확장 빌드, VSIX 41파일·격리 설치본 해시 검사가 통과했다. 실제 설치본에서는 메뉴 최상단에 최근 프로젝트 경로가 여러 줄로 삽입되어 Home File 구조가 실패했다. [0.155.0 설치 후보](desktop-01550-candidate-20261207.md)

2026-12-07 **Desktop 0.154.2 설치본 결과**: Desktop 0.154.2·내장 확장 0.304.0을 별도 폴더에 설치했고 패키지와 설치본 해시가 일치한다. 설치본의 1456×908 Home에서 햄버거를 직접 누르면 `File` 메뉴가 열렸다. 앞선 0.154.1의 `Edit` 오선택을 이 경로에서 고쳤다. 0.154.0 설치본에서는 Home 좌우 경계, 오른쪽 알림 버튼, 원격 SSH 입력과 연결 거부 패널을 직접 확인했고 0.154.1에서는 SSH 저장 호스트 목록의 Escape를 확인했다. 0.153.0 설치본에서는 공개 Maven 예제의 Ctrl 호버·클릭 선언 이동과 Home/File 원격 연결 네 탭 첫 화면을 확인했다. Workbench 전체 397건은 마지막 Home 드래그 영역 수정 전, Home·원격 집중 21건과 빌드는 그 수정 후 통과했다. Java 가져오기 103건과 SSH 포트 검사 2건도 통과했다. [0.154.2 설치 후보](desktop-01542-candidate-20261207.md) · [Home 관찰](idea-home-header-observation-20261207.md)

2026-12-07 **Desktop 0.152.4·내장 확장 0.302.3 격리 설치 후보**: 0.152.3 설치본에서 재현된 Project Enter 누락의 원인은 데스크톱 키 처리기가 확장 키 연결을 거르는 것이었다. Project 트리에 한정해 Enter와 연관 키를 네이티브 키맵에 연결했고, Project·키맵 검사 70건이 통과했다. 새 VSIX 41개 파일과 설치 파일 해시, 별도 폴더 설치를 확인했다. 실제 키 입력과 Ctrl+클릭 동일 위치 수락은 아직 재검사 전이며 **정식 P0 쌍 수락은 0/322**이다. [설치본 검사](desktop-01524-installed-review-20261207.md) · [기능표 상태](feature-status.json)

2026-12-07 **Desktop 0.152.3·내장 확장 0.302.2 격리 설치 검사**: 원본 Java 예제와 달랐던 Project 기본 폭·편집기 행 위치를 조정하고, Java 엔진이 준비되지 않은 경우에는 확실하게 식별되는 같은 패키지의 선언만 로컬 탐색하게 했다. 정상 JDT는 우선한다. VSIX 41개 파일과 설치 파일 해시, 별도 폴더 설치를 확인했다. 실제 설치본에서 Project 항목 선택 후 Enter는 입력이 전달됐으나 파일을 열지 못했고, 더블클릭은 `App.java`를 열었다. 같은 좌표의 Ctrl 호버·클릭은 아직 실행하지 않아 **정식 P0 쌍 수락은 0/322**이다. 216행 집계는 **구현 181·부분 17·미구현 6·호스트 제공 12**로 유지한다. [설치본 검사](desktop-01523-installed-review-20261207.md) · [Java 이동 관찰](java-navigation-paired-review.md) · [기능표 상태](feature-status.json)

2026-12-07 **Desktop 0.152.2·내장 확장 0.302.1 격리 설치 검사**: 설치본 검은 화면의 Workbench 바인딩과 한글 사용자 경로의 Java 엔진 압축 해제를 수정했다. 실제 설치본의 버튼으로 JDK 25·JDT LS·디버거를 설치하고 Java 서비스 준비를 확인했다. 원본 IntelliJ와 같은 공개 Maven 예제·1400 × 992 창에서 `greet` Ctrl 호버의 링크·팝업과 Ctrl+클릭의 `Greeter.java` 4행 이동을 양쪽에서 확인했다. 다만 Project 패널 폭과 편집기 헤더가 달라 클릭 좌표가 원본 (1121,238), 설치본 (975,255)로 다르다. `App.java` 선택 후 Enter도 설치본에서 열리지 않았다. 따라서 정식 원본·설치본 동일 위치 수락은 **P0 0/322**이고, 216행 집계는 **구현 181·부분 17·미구현 6·호스트 제공 12**로 유지한다. DataGrip 원본은 라이선스 창에서 본 화면 관찰이 멈췄다. 공개 릴리스는 게시하지 않았다. [설치본 검사](desktop-01522-installed-review-20261207.md) · [Java 이동 관찰](java-navigation-paired-review.md) · [기능표 상태](feature-status.json)

2026-12-07 **Desktop 0.152.0·내장 확장 0.302.0 격리 설치 후보**: DataGrip Value Editor의 셀 SQL 표현식 메뉴, 제한된 SQL Subquery as CTE, 여러 MySQL/MariaDB 객체의 Confirm Drop을 연결했다. IntelliJ의 기존 `.iml` 모듈을 검토 후 JDT 프로젝트로 가져오는 제한된 경로와 Java Run·Services의 기본 확장 등록표를 연결했다. 소유한 MariaDB/MySQL 서버에서 셀 표현식·CTE·다중 Drop 경로를 각각 확인했고, 실제 JDK 25/JDT LS 1.63에서 `.iml` 소스·JAR·모듈 간 정의 응답을 확인했다. 격리된 IntelliJ 원본에서는 Ctrl 호버 링크·안내와 Ctrl+클릭의 `Greeter.java` 선언 이동을 실제 입력으로 확인했다. 전체 오프라인 시험은 **4,075 통과·328 건너뜀·실패 0**, PR #60 공개 CI는 **8/8 통과**했다. VSIX 41개 파일과 Windows 설치 파일의 해시를 확인하고 별도 위치에 설치했다. **Rocketbrain 설치본 화면 입력과 원본·설치본 같은 화면 수락은 0건**이다. 216행 집계는 **구현 181·부분 17·미구현 6·호스트 제공 12**로 유지하며 제품 동등성으로 해석하지 않는다. [패키지 후보](desktop-01520-package-candidate-20261207.md) · [기능표 상태](feature-status.json) · [원본 Java 관찰](java-navigation-paired-review.md) · [`.iml` 범위](idea-existing-iml-module-source-152.md) · [화면 등록 경로](java-run-services-view-registration-152.md) · [DataGrip CTE](datagrip-sql-subquery-cte-source-152.md) · [다중 Drop](confirm-drop-multi-01520-source.md)

2026-12-06 **전수조사 범위 재확인**: 216행은 제품 전체 기능 수가 아니라 큰 기능 묶음이다. 정식 P0 화면 46개·322관문에서 원본·Rocketbrain 동일 입력 수락은 0건이고, Windows 키맵 400개도 공식 요약표 선정 범위다. [조사 상태와 종료 조건](census-closure-status-151.md)

2026-12-06 **Desktop 0.151.0·내장 확장 0.301.0 격리 설치 후보**: ClickHouse Projection 이름의 범위 제한된 Ctrl+B 이동과 PostgreSQL·사용자 정의 JDBC·SQL Server·Oracle·ClickHouse 기본 콘솔의 Files·Project 표시·열기·이름 변경·삭제를 소스에 연결했다. 0.151 전체 오프라인 시험은 **4,052 통과·328 건너뜀·실패 0**, 공개 PR 검사는 **10/10 통과**했다. 통합 집중 시험 **37/37**, 확장 빌드와 VSIX 41파일·Windows 설치 파일 해시 검사도 통과했다. 공식 DataGrip 신규 흐름 35개의 세부 수락 계약과 IntelliJ 공식 흐름 124개의 기존 기능표 대응을 기록했다. 등록된 0.59 설치본의 Java Ctrl+클릭 보정 코드 부재를 확인했지만, 사용자가 겪은 전면 무반응의 원인이나 현재 후보의 해결 여부는 화면에서 확인하지 못했다. 216행 집계는 **구현 181·부분 17·미구현 6·호스트 제공 12**로 유지한다. 원본·설치본 같은 입력 수락은 P0 화면 **0/322**, 공급자 **0/357**, 선정 키맵 **0/400**, 별도 팝업 **0/14**다. [패키지 후보](desktop-01510-package-candidate-20261206.md) · [DataGrip 35개 계약](datagrip-35-acceptance-backlog-158.md) · [IntelliJ 124개 대조](idea-124-flow-map-151.md) · [Ctrl+클릭 조사](java-ctrl-click-01510-registered-followup.md)

2026-12-06 **Desktop 0.150.0·내장 확장 0.300.0 격리 설치 후보**: Java Clone 기본 위치와 Enterprise 선택 계정 토큰 교체, DataGrip 탐색기 F4의 공급자별 기본 콘솔 재사용, PostgreSQL·SQL Server·Oracle·ClickHouse 저장 후 연결·재시도, ClickHouse Projection의 제한된 읽기 전용 정의를 소스에 연결했다. 집중 시험 **78/78**(실제 JDK 작업자 1건 포함), Workbench **389/389**, 확장 빌드, VSIX 41파일 및 Windows 설치 파일·해시 검사가 통과했다. DataGrip 공식 후보 75페이지는 42개 흐름과 기존 96행에 대조했으며 35개 흐름에 추가 세부 계약이 필요하다. 216행 집계는 **구현 181·부분 17·미구현 6·호스트 제공 12**로 유지하고 제품 동등성으로 해석하지 않는다. 원본·설치본 같은 입력 수락은 P0 화면 **0/322**, 공급자 **0/357**, 선정 키맵 **0/400**, 별도 팝업 **0/14**다. 원본·설치본 관찰과 새 공급자의 실서버 검증, 공개 릴리스는 남았다. [패키지 후보](desktop-01500-package-candidate-20261206.md) · [가져오기 대조](idea-2026-3-project-entry-flow-audit-157.md) · [DataGrip 흐름 대조](datagrip-75-flow-map-158.md) · [F4 범위](datagrip-explorer-f4-20261206.md)

2026-12-06 **Desktop 0.149.0·내장 확장 0.299.0 격리 설치 후보**: Java Home 최근 프로젝트 그룹·SVG 아이콘, Project의 Java Class 생성, File의 프로젝트 닫기, Window의 실제 Java 창 목록·전환, System Settings의 창 복원·기본 프로젝트 위치를 소스에 연결했다. Database Explorer의 Delete 대상 구분과 ClickHouse 중앙 연결·`No auth`·JDBC 테이블 종류도 추가했다. 통합 Workbench 시험 **385/385** 뒤 기본 프로젝트 위치 집중 시험 **3/3**, ClickHouse 실제 JDK 작업자 포함 집중 시험 **7/7**, 확장 빌드·VSIX 41파일·Windows 설치 파일 생성 및 해시 검사가 통과했다. 이전 중간 통합 오프라인 시험은 **4,006 통과·328 건너뜀·실패 0**이며 최종 소스의 공개 CI는 별도로 확인한다. 원본·설치본 동일 입력 수락은 **0/322**, 공급자 **0/357**로 유지한다. ClickHouse 실제 서버·Projection 기능과 GUI는 미검증 또는 미구현이다. 216행 판정은 **구현 181·부분 17·미구현 6·호스트 제공 12**이며 제품 동등성 점수가 아니다. [소스 차이](p0-source-audit-delta-156.md) · [ClickHouse 요구사항](datagrip-clickhouse-settings-ledger-156.md) · [핵심 기능표 재감사](core-flow-feature-status-audit-20261206.md) · [패키지 후보](desktop-01490-package-candidate-20261206.md) · [초안 PR #57](https://github.com/Fenrindale/Rocketbrain/pull/57)

2026-12-06 **설치본 관찰 준비**: 원본과 0.148.0 격리 후보의 별도 프로필·공개 Maven 표본을 준비했다. 정확한 창의 입력 후 제목·크기 변경을 기록하고, Ctrl+클릭은 같은 창·좌표의 2분 이내에 봉인된 Ctrl+호버 증거가 있어야 결합하도록 했다. 관찰 도구 집중 합성 시험 **23/23**이 통과했다. [등록 0.59.0 사용자 설정 점검](java-ctrl-click-installed-settings-audit-154.md)에서 전역 modifier 재정의는 발견되지 않았으나 실패 원인은 확정되지 않았다. 원본·설치본 화면 입력은 잠금 해제 완료 통지 전까지 **0건**이다. [CLI 관찰 절차](clean-room-cli-paired-observation.md)

2026-12-06 **Desktop 0.148.0·내장 확장 0.298.0 격리 설치 후보**: IntelliJ Project의 Scratches and Consoles에 메뉴·클릭 설정·Space 미리보기·키보드 경로를 연결하고 Java 스크래치를 프로젝트 간 공유하도록 옮겼다. DataGrip의 저장된 SQLite·DuckDB 데이터 소스에서는 관찰된 Tables/Views 필터를 View Options에 연결했다. 집중 소스 시험 **83 통과·1 건너뜀**, 전체 오프라인 시험 **3,988 통과·327 건너뜀·실패 0**, 확장 빌드 통과. 관리형 SQL 콘솔의 MariaDB·MySQL 실서버 시험은 각 **1/1 통과**, Enterprise HTTPS 실복제·관리형 JDT 정의 응답도 각 **1/1 통과**했다. 격리 설치 파일과 내장 확장 해시는 확인했지만 원본·설치본 동일 입력 수락은 **0건**이다. 216행 집계와 공개 릴리스는 바꾸지 않았다. [초안 PR #57](https://github.com/Fenrindale/Rocketbrain/pull/57) · [격리 설치 근거](desktop-01480-package-candidate-20261206.md) · [Project 경로](project-scratches-and-consoles-source-149.md) · [전역 Java 스크래치](java-global-scratch-source-150.md) · [DataGrip 필터](datagrip-view-options-saved-providers-source-149.md) · [DB 실서버 범위](source-149-managed-console-live-20261206.md) · [Enterprise 검사 범위](source-149-enterprise-headless-20261206.md)

2026-12-06 **0.148 Enterprise SSH 소스 후보**: GHE.com의 tenant SSH 사용자명을 저장소 목록, Clone 화면, 백엔드 검증에 연결했다. 일반 Repository URL의 SSH 설정 사용과 Enterprise Server의 기존 URL 동작은 유지한다. Clone 시험 **60/60**이 통과했다. 기존 대형 검증 사본은 HTTPS이므로 이 SSH 변경은 현재 보고된 가져오기 실패의 해결책으로 판정하지 않았다. 원본·설치본 동일 입력 수락은 아직 없다. 216행 집계와 배포 버전은 변경하지 않는다. [범위](enterprise-ghe-cloud-ssh-148.md) · [HTTPS 점검](ghe-https-import-readonly-audit-148.md)

2026-12-06 **Desktop 0.147.0·내장 확장 0.297.0 격리 설치 후보**: New Module의 경로 대소문자 처리, Editor Tabs Left/Right 배치와 기본 10개·그룹별 탭 제한·Close unchanged, Amazon DynamoDB Local의 중앙 연결과 읽기 전용 탐색·쿼리·그리드를 연결했다. 통합 Workbench 시험 **367/367**, 집중 시험 **23/23**, 공식 DynamoDB Local 실서버 **1/1**, VSIX 41개 파일 및 설치본 해시 검사가 통과했다. Close unused와 DynamoDB AWS Profile·원격·쓰기는 아직 없다. [초안 PR #55](https://github.com/Fenrindale/Rocketbrain/pull/55)는 배포 전 검토 중이며 원본·설치본 동일 입력 수락은 아직 없다. 216행 집계와 P0 수락 건수는 변경하지 않는다. [좌우 탭 근거](editor-tabs-core-layout-gap-145.md) · [탭 제한 근거](editor-tab-limit-source-candidate-147.md) · [DynamoDB Local 근거](dynamodb-local-provider-source-147.md) · [격리 설치 후보](desktop-01470-package-candidate-20261206.md)

2026-12-06 **Desktop 0.146.0·내장 확장 0.296.0 격리 설치 후보**: Java Ctrl+클릭 경로의 제한된 진단, Project 루트의 검토 후 Maven·Gradle New Module 생성과 Java 재동기화, Editor Tabs의 Top/Bottom/None 코어 배치를 연결했다. 집중 시험 **59/59**, 확장 빌드, VSIX 41파일·설치본 해시 검사가 통과했다. 원본 New Module 마법사와 탭 위치·Ctrl+클릭의 실제 설치본 동작은 아직 동일 입력으로 대조하지 않았다. 216행은 **구현 181·부분 17·미구현 6·호스트 제공 12**이며 제품 동등성 점수가 아니다. 원본·설치본 동일 입력 수락은 P0 화면 **0/322**, 공급자 **0/357**, 선정 키맵 **0/400**, 별도 팝업 **0/14**다. [소스 범위](desktop-01460-source-status-20261206.md) · [설치 후보](desktop-01460-package-candidate-20261206.md) · [New Module 범위](new-module-backend-146.md) · [P0 소스 감사 보충](p0-source-audit-delta-146.md)

2026-12-06 **Desktop 0.145.0·내장 확장 0.295.0 격리 설치 후보**: Editor Tabs의 탭 닫기 후 활성 탭 선택을 Code OSS 코어까지 연결하고, DataGrip LocalDB의 별도 설정 초안·로컬 인스턴스 조회를 추가했다. LocalDB 연결·저장은 미지원이다. 통합 집중 시험 **42/42**, Workbench **362/362**, 입력 없는 관찰 하네스 **10/10**, VSIX 41파일·설치본 해시 검사가 통과했다. 현재 소스의 대형 Enterprise 실원격 헤드리스 Clone·JDT 시험 **1/1**도 통과했으며 설치본 화면 수락은 아니다. 216행 기능표는 **구현 181·부분 17·미구현 6·호스트 제공 12**이며 제품 동등성 점수가 아니다. 원본·설치본 동일 입력 수락은 P0 화면 **0/322**, 공급자 **0/357**, 선정 키맵 **0/400**, 별도 팝업 **0/14**다. [소스 범위](desktop-01450-source-status-20261206.md) · [설치 후보](desktop-01450-package-candidate-20261206.md) · [등록본 Ctrl+클릭 조사](java-ctrl-click-registered-versus-isolated-145.md) · [Project New Module 결손](idea-new-module-wizard-gap-145.md)

2026-12-06 **LocalDB 설정 초안 소스 작업**: 중앙 연결창에서 SQL Server LocalDB를 별도 항목으로 열고 Windows 인스턴스 조회·Default/URL only·인증 입력 배치를 연결했다. **실제 연결·저장·탐색은 미지원**이며, 원본·설치본 동일 입력 공급자 관문 **0/357**을 유지한다. [범위와 근거](datagrip-localdb-setup-only-145.md)

2026-12-06 **Desktop 0.144.0·내장 확장 0.294.0 격리 설치 후보**: Eclipse 가져오기에서 취소·폴더 열기 실패 후 이전 모델을 복구하고, 격리 JDT의 JDK·검토된 JAR 정의 이동을 연결했다. Java 가져오기 회귀 **131/131**, 실제 JDT **1/1**, VSIX 41파일·설치본 해시 검사가 통과했다. 0.143의 소유 임시 MySQL·MariaDB 시험 결과는 보존한다. 216행 기능표는 **구현 181·부분 17·미구현 6·호스트 제공 12**이며 제품 동등성 점수가 아니다. 원본·설치본 동일 입력 수락은 P0 화면 **0/322**, 공급자 **0/357**, 선정 키맵 **0/400**, 별도 팝업 **0/14**다. [소스 범위](desktop-01440-source-status-20261206.md) · [설치 후보](desktop-01440-package-candidate-20261206.md)

2026-12-06 **Desktop 0.143.0·내장 확장 0.293.0 격리 설치 후보**: DataGrip 데이터 소스의 비밀번호·범위 보존 복제와 기본 MySQL/MariaDB 클립보드 Copy/Paste, 단일 Eclipse 프로젝트의 별도 JDT 모델 가져오기를 연결했다. 집중 시험 **53/53**, Java 가져오기 회귀 **123/123**, 실제 JDT **1/1**, 소유 임시 MySQL **8.4.13**·MariaDB **11.4.8** 시험과 VSIX 41파일·설치본 해시 검사가 통과했다. 216행 기능표는 **구현 181·부분 17·미구현 6·호스트 제공 12**다. 잠금 해제 통지 전이라 원본·설치본 동일 입력 수락은 P0 화면 **0/322**, 공급자 **0/357**, 선정 키맵 **0/400**, 별도 팝업 **0/14**다. [소스 범위](desktop-01430-source-status-20261206.md) · [설치 후보](desktop-01430-package-candidate-20261206.md)

2026-12-06 **Desktop 0.142.0·내장 확장 0.292.0 격리 설치 후보**: DataGrip 설정 ZIP의 전역 MySQL/MariaDB 소스와 기본 드라이버 설명을 구성요소별로 검토·저장하고 다른 프로젝트의 탐색기에서 전역 소스를 표시한다. 손상된 전역 상태가 Java 시작을 막는 문제와 ZIP의 잘못된 Code Style이 DB 가져오기를 막는 문제도 고쳤다. 드라이버 설명은 연결 설정에 아직 사용되지 않는다. 집중 소스 시험 **128/128**, Workbench 전체 **359/359**와 수정 뒤 ZIP 화면 **5/5**, VSIX 41파일·격리 설치본 해시 검사가 통과했다. 실제 DataGrip 2026.3 ZIP 및 원본·설치본 동일 입력 수락은 남아 있어 P0 화면 **0/322**, 공급자 **0/357**, 선정 키맵 **0/400**, 별도 팝업 **0/14**다. [소스 범위](desktop-01420-source-status-20261206.md) · [설치 후보](desktop-01420-package-candidate-20261206.md) · [Java 클릭 관찰 계획](desktop-01410-paired-java-navigation-cli-plan.md)

2026-12-06 **Desktop 0.141.0·내장 확장 0.291.0 격리 설치 후보**: 기존 IntelliJ의 중첩 모듈 `.iml` 교체·복구, Gradle 연결 해제·재연결, DataGrip의 제한된 MySQL/MariaDB 프로젝트 데이터 소스 첫 열기 복원과 프로필별 SQL 콘솔 보존을 추가했다. Eclipse 원본을 보존하는 별도 JDT 모델은 실제 엔진에서 입증했으나 제품 가져오기 화면에는 연결되지 않은 시제품이다. 집중 소스 시험 **68/68**, Workbench 관련 시험 **66/66**, 실제 Eclipse/JDT 시험 **1/1**, VSIX 41파일·격리 설치본 해시 검사가 통과했다. 전역 DataGrip 설정 ZIP, 프로젝트 폴더 배치 복원, Eclipse 제품 연결과 원본·설치본 동일 입력은 남았다. 쌍 수락은 P0 화면 **0/322**, 공급자 연결 **0/357**, 선정 키맵 **0/400**, 별도 팝업 **0/14**다. [소스 범위](desktop-01410-source-status-20261206.md) · [설치 후보](desktop-01410-package-candidate-20261206.md)

2026-12-06 **Desktop 0.140.0·내장 확장 0.290.0 격리 설치 후보**: IntelliJ 기존 소스의 `.idea`·루트 `.iml` 교체 확인과 복구, Maven 가져오기 JVM 설정, Gradle 도구창의 Link Project를 연결했다. 실제 Gradle/JDT에서 두 모듈의 main/test 소스 루트·Java 수준·의존성·정의 이동과 재시작 후 모델을 확인했고, Eclipse 원본 메타데이터가 JDT 초기 탐색에서 변경되는 차이를 실측했다. 통합 소스 회귀 **391/391**, Gradle·Maven 실연결 **각 1/1**, VSIX 41파일·Windows 격리 설치 해시 검사가 통과했다. Maven importer 전용 프로세스, Eclipse 별도 메타데이터 위치, Gradle 프로젝트별 설정과 Unlink/Relink는 부분 상태다. 원본·설치본 동일 입력 수락은 P0 화면 **0/322**, 공급자 **0/357**, 선정 키맵 **0/400**, 별도 팝업 **0/14**로 그대로다. [소스 범위](desktop-01400-source-status-20261206.md) · [설치 후보](desktop-01400-package-candidate-20261206.md) · [Eclipse 보존 차이](eclipse-import-metadata-isolation-140.md)

2026-12-06 **0.139 요구사항 조사**: 제공된 IntelliJ·과거 Rocketbrain 화면의 배치 21항목, DataGrip 주요 16계열의 96개 소스 단계, IntelliJ 가져오기 공개 표본 5종을 추가했다. 앱 후보는 Desktop **0.138.0**·내장 확장 **0.289.0** 그대로다. 표본 시험 **6/6**과 원장 검사가 통과했지만, 원본·설치본 동일 입력 수락은 P0 화면 **0/322**, 공급자 **0/357**, 선정 키맵 **0/400**, 별도 팝업 **0/14**다. [조사 상태](census-01390-status-20261206.md) · [배치 계약](idea-user-screenshot-layout-acceptance-139.md) · [DB 단계](datagrip-provider-stages-139.md) · [공개 표본](idea-import-public-fixtures-139.md)

Desktop **0.138.0**·내장 확장 **0.289.0** 격리 설치 후보에서는 IntelliJ Project Structure의 JAR 아티팩트 마법사와 제한된 JDK 빌드, DataGrip JDBC 진단 설정의 재시작 후 복원, 가져오기 흐름 세부 수락 계약 24건을 추가했다. Java Ctrl+클릭의 등록 앱 0.59.0과 격리 후보 0.137.0 차이를 읽기 전용으로 조사했다. JAR·Project·JDBC 집중 시험 **21/21**, Workbench **356/356**, 확장 빌드가 통과했다. 원본·설치본 같은 입력 수락은 P0 화면 **0/322**, 공급자 연결 **0/357**, 선정 키맵 **0/400**, 별도 팝업 **0/14**다. 기존 216행 분류 **구현 182·부분 16·미구현 6·호스트 제공 12**는 제품 동등성 수치가 아니다. [소스 상태](desktop-01380-source-status-20261206.md) · [설치 후보](desktop-01380-package-candidate-20261206.md) · [아티팩트](idea-jar-artifact-source-138.md) · [JDBC 진단](datagrip-jdbc-log-settings-source-138.md) · [가져오기 세부 원장](idea-import-granular-acceptance-138.md) · [Java 클릭 조사](java-ctrl-click-01380-readonly-profile-check.md)

Desktop **0.137.0**·내장 확장 **0.288.0** 격리 설치 후보에서 IntelliJ의 파일 형식 연결 팝업·File 메뉴·Settings 트리 경로를 추가했다. IDEA 30개·DataGrip 23개의 후속 화면 흐름을 공식 문서와 기존 계약에 대조했으며 정식 분모는 늘리지 않았다. Project·파일 연결 시험 **40/40**, Workbench 시험 **355/355**, VSIX 41개 파일·격리 설치본 해시 검사가 통과했다. 원본·설치본 같은 입력 수락은 P0 화면 **0/322**, 공급자 연결 **0/357**, 선정 키맵 **0/400**, 별도 팝업 **0/14**로 그대로다. 기존 216행 분류 **구현 182·부분 16·미구현 6·호스트 제공 12**는 제품 동등성 수치가 아니다. [소스 상태](desktop-01370-source-status-20261206.md) · [설치 후보](desktop-01370-package-candidate-20261206.md) · [DataGrip 흐름](datagrip-visual-flow-review-137.md) · [IntelliJ 흐름](idea-visual-flow-review-137.md) · [동일 입력 계획](ui-paired-next-input-plan-137.md)

Desktop **0.136.0**·내장 확장 **0.287.0** 격리 설치 후보에서 IntelliJ Project의 두 파일·폴더 비교와 외부 파일 변경 충돌 화면을 연결했다. 공식 문서의 후속 화면 흐름 21건을 기존 46개 P0 계약에 중복 대조했고 정식 분모는 늘리지 않았다. Workbench 소스 시험 **353/353**, Project 비교·키 문맥 시험 **63/63**, 전체 오프라인 재실행 **3,796통과·0실패·323건너뜀**, 공개 CI **10/10**, VSIX 41개 파일·격리 설치본 해시 검사가 통과했다. 첫 로컬 전체 실행의 Micronaut 실패는 단독 20회와 전체 재실행에서 재현되지 않았고 원인은 확정하지 않았다. 원본·설치본 같은 입력 수락은 P0 화면 **0/322**, 공급자 연결 **0/357**, 선정 키맵 **0/400**, 별도 팝업 **0/14**로 그대로다. 기존 216행 분류 **구현 182·부분 16·미구현 6·호스트 제공 12**는 제품 동등성 수치가 아니다. [소스 상태](desktop-01360-source-status-20261206.md) · [설치 후보](desktop-01360-package-candidate-20261206.md) · [후속 화면 원장](official-user-flow-priority-overlay-136.md) · [동일 입력 계획](ui-paired-next-input-plan-136.md)

Desktop **0.135.0**·내장 확장 **0.286.0** 소스 후보를 준비하며 P0 우선 화면 **46/46개·322개 관문**을 0.134 소스의 진입점·화면·결과 코드와 다시 대조했다. 제한된 소스 경로 23개, 주요 경로가 부분 상태인 화면 23개다. DataGrip 51계열은 전용 중앙 경로 12개, MongoDB 별도 경로 1개, Basic 사용자 JDBC 설정 진입 21개, 이름별 설정 경로가 없는 Complete 17개로 구분했다. 이후 Add 목록에서 Basic 공급자의 JDBC 설정 진입을 활성화하고 DataGrip 새 프로젝트 취소 시 이번 호출에서 만든 빈 폴더를 제거했다. 이 수정을 원본·설치본 동등성으로 세지 않는다. 신뢰를 허용한 뒤 창 열기가 거부된 경우 전역 신뢰 허용 상태는 되돌리지 않는다. 같은 입력 수락은 P0 화면 **0/322**, 공급자 연결 **0/357**, 선정 키맵 **0/400**, 별도 팝업 **0/14**다. 기존 216행 분류는 변하지 않았다. [P0 001–023](p0-source-recheck-001-023-135.json) · [P0 024–046](p0-source-recheck-024-046-135.json) · [공급자 경로](datagrip-provider-depth-recheck-135.json)

[0.135 소스 변경](desktop-01350-source-status-20261206.md) · [격리 설치 후보](desktop-01350-package-candidate-20261206.md)

Desktop **0.134.0**·내장 확장 **0.285.0** 격리 설치 후보는 복원 불가 Java 소스 인덱스에서 Maven·Gradle 가져오기를 되살리고, Clone 뒤 Java 소스가 인식된 상태를 화면의 성공 경로에 연결했다. DataGrip 쿼리 결과 툴바에는 SQL 팝업과 재실행·복사·소스 이동을 추가했다. 실제 GitHub Enterprise 프로젝트의 얕은 Clone과 JDT Gradle 프로젝트 **15개·소스 루트 44개**를 헤드리스로 확인했다. 전체 오프라인 시험 **3,780통과·0실패·323건너뜀**, VSIX 41개 파일·격리 설치본 해시와 Windows CI **10/10**이 통과했다. 원본·설치본 같은 입력 수락은 P0 화면 **0/322**, 공급자 **0/357**, 선정 키맵 **0/400**, 별도 팝업 **0/14**다. 기존 216행 분류 **구현 182·부분 16·미구현 6·호스트 제공 12**는 제품 동등성 점수가 아니다. [소스 상태](desktop-01340-source-status-20261206.md) · [격리 설치 후보](desktop-01340-package-candidate-20261206.md)

Desktop **0.133.0**·내장 확장 **0.284.0** 격리 설치 후보는 IntelliJ Project File Nesting 설정·트리 묶음과 Java 선언의 `Alt+Enter → Add Javadoc`을 제한된 범위로 연결했다. DataGrip 디렉터리 Copy의 “Open in editor”는 화면 결과를 추측해 구현하지 않고 7관문 관찰 계약을 추가했다. IDEA 추가 후보 103개 중 제한된 소스 경로 9개·미판정 82개, 설정 226행 중 개별 계약 25개이며 DataGrip 미연결 593행 중 제한된 소스 경로 5개다. 관련 시험 **60통과·1건너뜀**, Workbench **346/346**, VSIX 41개 파일·격리 설치본 해시가 통과했다. 원본·설치본 같은 입력 수락은 P0 화면 **0/322**, 공급자 **0/357**, 선정 키맵 **0/400**, 별도 팝업 **0/14**다. 기존 216행 분류는 **구현 182·부분 16·미구현 6·호스트 제공 12**로 동등성 점수가 아니다. [소스 상태](desktop-01330-source-status-20261206.md) · [격리 설치 후보](desktop-01330-package-candidate-20261206.md)

Desktop **0.132.2**·내장 확장 **0.283.2** 격리 설치 후보는 Windows 경로 별칭 때문에 남았던 DataGrip 디렉터리 Copy 뒤 Files 선택을 파일 시스템의 디렉터리 식별자로 추적하도록 수정했다. Copy·Files 소스 시험 **17건 통과·1건너뜀**, 빌드, VSIX 41개 파일·설치본 해시와 Windows CI **10/10**이 통과했다. 원본·설치본의 같은 입력 검증은 아직 결과를 기다린다. P0 화면 **0/322**, 공급자 **0/357**, 선정 키맵 **0/400**, 별도 팝업 **0/14**의 쌍 수락은 그대로다. [소스 수정](desktop-01322-source-status-20261206.md) · [격리 설치 후보](desktop-01322-package-candidate-20261206.md)

Desktop **0.132.1**·내장 확장 **0.283.1** 격리 설치 후보는 Windows CI에서 확인한 DataGrip Copy의 짧은 경로·실제 경로 불일치를 수정했다. 디렉터리 복사 뒤 Files 트리의 소유 루트와 선택 노드를 실제 경로 기준으로 찾는다. 관련 소스 시험 **17건 통과·1건너뜀**, 빌드, VSIX 41개 파일·설치본 해시 검사가 통과했다. 원본·설치본의 같은 입력 수락은 P0 화면 **0/322**, 공급자 **0/357**, 선정 키맵 **0/400**, 별도 팝업 **0/14**다. [소스 수정](desktop-01321-source-status-20261206.md) · [격리 설치 후보](desktop-01321-package-candidate-20261206.md)

Desktop **0.132.0**·내장 확장 **0.283.0** 격리 설치 후보는 IntelliJ 프로젝트 템플릿의 전체 프로젝트 저장·생성·관리와 DataGrip 파일 Copy 대화상자를 연결했다. IDEA 설정 226행 중 25행, DataGrip 미연결 593행 중 5행에 개별 수락 계약을 작성했다. GitHub Enterprise Clone→Java Import는 7단계로 나눠 재검토했다. 수정 전 병합 소스 시험 **412통과·1건너뜀**, 수정 후 관련 시험 **30통과·1건너뜀**, VSIX 41개 파일·설치본 해시 검사가 통과했다. 원본과 설치본의 같은 입력 수락은 P0 화면 **0/322**, 공급자 **0/357**, 선정 키맵 **0/400**, 별도 팝업 **0/14**다. 기존 216행 분류는 **구현 182·부분 16·미구현 6·호스트 제공 12**로 동등성 점수가 아니다. [소스 상태](desktop-01320-source-status-20261206.md) · [격리 설치 후보](desktop-01320-package-candidate-20261206.md) · [IDEA 계약](idea-priority-control-acceptance-132.json) · [DataGrip 계약](datagrip-orphan-control-ledger-131.json)

Desktop **0.131.0**·내장 확장 **0.282.0** 격리 설치 후보는 IntelliJ 추가 후보 **103그룹·설정 226행**, DataGrip UI 미연결 **593행**을 출처·조건·소스 경로·설치본 검증 상태로 분리했다. Advanced Settings의 Find / Replace 미리보기 상한을 Find in Files·Show Usages에 연결하고, Windows Ctrl+C/X·IntelliJ Ctrl+Space의 키 우선순위 충돌을 수정했다. 병합 집중 시험 **388/388**, UI 원장 시험 **3/3**, VSIX·격리 설치본 해시 대조가 통과했다. 원본과 설치본의 동일 입력 수락은 P0 화면 **0/322**, 공급자 **0/357**, 선정 키맵 **0/400**, 별도 팝업 **0/14**로 유지된다. 기존 216행의 구현 182·부분 16·미구현 6·호스트 제공 12는 제품 동등성 점수가 아니다. [소스 상태](desktop-01310-source-status-20261206.md) · [격리 설치 후보](desktop-01310-package-candidate-20261206.md) · [IntelliJ 추가 원장](idea-p1-traceability-gaps-131.json) · [DataGrip 컨트롤 원장](datagrip-orphan-control-ledger-131.json)

Desktop **0.130.0**·내장 확장 **0.281.0** 격리 설치 후보에서는 P0 화면 46개를 다시 대조해 **322개 소스 관문**을 기록했다. 화면 23개는 제한된 소스 경로가 있고 23개는 주요 경로가 부분 상태다. Keymap 액션 트리, DataGrip 파일 검색 대화상자, Gradle 사용자 정의 Java 루트의 소스 전용 복구, Windows 단어 이동 키 네 개를 연결했다. Workbench **340/340**, 집중 시험 **41/41**, 빌드와 VSIX·설치 파일·격리 설치본 해시가 통과했다. 원본과 설치본의 같은 입력으로 수락한 화면은 **0/322**, 공급자 **0/357**, 선정 키맵 **0/400**이다. 기존 216행 분류 **구현 182·부분 16·미구현 6·호스트 제공 12**는 제품 동등성 수치가 아니다. [소스 상태](desktop-01300-source-status-20261206.md) · [격리 설치 후보](desktop-01300-package-candidate-20261206.md) · [P0 원장](p0-source-gap-audit-20261202.json)

Desktop **0.129.0**·내장 확장 **0.280.0** 격리 설치 후보는 Project의 External Libraries에서 선택한 JAR 클래스 또는 클래스 디렉터리 소스를 여는 경로를 연결했다. `_Helper` 같은 Java 이름과 `Open in Right Split`의 우클릭 대상도 수정했다. 라이브러리 집중 시험은 **34 통과·1 건너뜀**, 실제 JDT 통합 시험은 **2/2**, Workbench 회귀는 **336/336** 통과했다. Maven Importer 전용 JDK는 아키텍처 공백으로 남는다. 원본·설치본 동일 입력 수락은 여전히 **0건**이며 216행 분류는 **구현 182·부분 16·미구현 6·호스트 제공 12**다. [소스 상태](desktop-01290-source-status-20261206.md) · [격리 설치 후보](desktop-01290-package-candidate-20261206.md) · [동일 입력 계획](ui-paired-next-input-plan-129.md) · [라이브러리 열기](project-library-entry-open-source-129.md) · [Maven 가져오기 JDK](idea-maven-importer-jdk-architecture-129.md)

Desktop **0.128.0**·내장 확장 **0.279.0** 격리 설치 후보는 DataGrip 결과를 중앙 편집기 탭으로 옮기는 흐름, Basic 21계열의 사용자 JDBC 진입, Project Appearance의 Members·Library Contents·Abbreviate Qualified Names, 도구창 바 이름 표시와 Alt 일시 표시를 연결했다. 헤드리스 통합 집중 시험은 **447/447** 통과했다. Windows 잠금으로 원본·설치본 동일 입력 수락은 여전히 P0 화면 **0/322**, 공급자 **0/357**, 선정 키맵 **0/400**, 별도 팝업 **0/14**다. 기존 216행 분류 **구현 182·부분 16·미구현 6·호스트 제공 12**는 제품 동등성 점수가 아니다. [소스 상태](desktop-01280-source-status-20261206.md) · [격리 설치 후보](desktop-01280-package-candidate-20261206.md) · [동일 입력 계획](ui-paired-next-input-plan-128.md)

Desktop **0.127.0**·내장 확장 **0.278.0** 격리 설치 후보는 Java Project 헤더의 Behavior·Appearance·Sort By 하위 메뉴, Java 모드 오른쪽 Database Explorer 버튼, DataGrip 탐색기 툴바의 View Options 메뉴와 MySQL/MariaDB 트리 표시 설정을 연결했다. 통합 선택 시험 **389/389**, 빌드, VSIX 41개 파일·설치본 해시 대조가 통과했고 등록 앱 0.59.0은 그대로다. 메뉴의 위치·동작을 원본과 설치본에서 같은 입력으로 수락한 건수는 아직 **0**이다. 기존 216행 분류 **구현 182·부분 16·미구현 6·호스트 제공 12**는 제품 동등성 점수가 아니다. [소스 상태](desktop-01270-source-status-20261206.md) · [격리 설치 후보](desktop-01270-package-candidate-20261206.md) · [Project 메뉴](project-view-options-submenus-source-129.md) · [DB 메뉴](datagrip-database-explorer-view-options-129.md)

Desktop **0.126.0**·내장 확장 **0.277.0** 격리 설치 후보는 Git 실행 파일 선택, Maven Runner JRE, DataGrip 질의 결과의 현재 캡처 행 페이지 탐색, 단일 셀 즉시 제출, 셀 빠른 작업 툴바를 추가했다. VSIX와 격리 설치본의 해시가 일치하며 등록 앱 0.59.0은 그대로다. 전체 오프라인 시험은 **4,018건 중 3,696 통과·322 건너뜀·0 실패**다. 공식 IDEA 문서 1,275개에는 본문 해시 근거를 채웠고, DataGrip 공식 본문 75개를 다시 확인했으며 URL과 계약 ID는 모두 기존 정식 워크플로 원장에 있었다. 신규 계약·URL은 0개이고 기존 계약의 수락 분기 8개를 더 구체화했다. Data Editor 설정 34행의 현재 소스 판정은 제한된 경로 **9**, 관련 동작 **4**, 검토 경로 대응 미발견 **21**이다. 기존 216행은 **구현 182·부분 16·미구현 6·호스트 제공 12**로 유지한다. 이 분류는 제품 동등성 점수가 아니다. 원본·설치본 동일 입력 수락은 P0 화면 **0/322**, 공급자 **0/357**, 선정 키맵 **0/400**, 별도 팝업 **0/14**다. [소스 상태](desktop-01260-source-status-20261206.md) · [격리 설치 후보](desktop-01260-package-candidate-20261206.md) · [Ctrl+클릭 감사](java-ctrl-click-source-audit-126.md) · [DataGrip 원장 재대조](datagrip-official-body-reconciliation-128.md) · [View Options 갭](view-options-flow-gap-128.md)

Desktop **0.125.0**·내장 확장 **0.276.0** 격리 설치 후보는 GitHub/Enterprise 저장소의 SSH 복제 선택, DataGrip 테이블 그리드의 페이지 탐색 위치 네 가지, 복수 테이블·뷰 Java POJO 생성을 연결했다. Ctrl+클릭 진단은 호버·실제 클릭·직접 정의 요청을 분리했다. 오프라인 시험은 **3,677 통과·322 건너뜀·0 실패**, VSIX와 설치본 해시가 일치했다. Data Editor 설정 34행은 제한된 설정·동작 5·관련 동작 5·검토 경로 대응 미발견 24다. 기존 216행은 **구현 182·부분 16·미구현 6·호스트 제공 12**로 유지하며 동등성 점수가 아니다. 원본·설치본 동일 입력 수락은 P0 화면 **0/322**, 공급자 **0/357**, 선정 키맵 **0/400**, 별도 팝업 **0/14**다. [소스 상태](desktop-01250-source-status-20261206.md) · [격리 설치 후보](desktop-01250-package-candidate-20261206.md) · [별도 여섯 화면 계약](datagrip-six-screen-contracts-125.md)

Desktop **0.124.0**·내장 확장 **0.275.0** 격리 설치 후보는 Enterprise Clone의 기존 GitHub CLI 로그인, DataGrip SQL Type Info, 제한된 Workspace Data Source 조회를 연결했다. MariaDB·MySQL 소유 서버 조회, 오프라인 시험 **3,668 통과·322 건너뜀·0 실패**, VSIX와 설치본 해시를 확인했다. Data Editor 설정 34행은 직접 연결 4·관련 동작 6·검토 경로 미발견 24로 다시 분류했다. 기존 216행 상태는 **구현 182·부분 16·미구현 6·호스트 제공 12**이며 제품 동등성 수치가 아니다. 원본·설치본 동일 입력 수락은 P0 화면 **0/322**, 공급자 **0/357**, 선정 키맵 **0/400**, 별도 팝업 **0/14**다. [소스 상태](desktop-01240-source-status-20261206.md) · [격리 설치 후보](desktop-01240-package-candidate-20261206.md)

Desktop **0.123.0**·내장 확장 **0.274.0** 격리 설치 후보는 DataGrip 2026.3의 DuckDB 파일·메모리·URL 연결 선택지와 미신뢰 프로젝트의 DB 연결 승인 흐름을 중앙 화면에 연결했다. DuckDB 연결은 안전한 로컬·읽기 전용 범위이며 지속 메모리 세션과 임의 JDBC URL은 남는다. 병합 후 중앙 연결 시험 **41/41**, 관련 Workbench 시험 **14/14**, 공식 DuckDB CLI 실제 경로 **6/6**, VSIX 41개 파일·격리 설치본 해시와 GitHub CI **10/10**이 통과했다. 원본·설치본 동일 입력 수락은 P0 화면 **0/322**, 공급자 **0/357**, 선택 키맵 **0/400**, 별도 팝업 **0/14**다. 216행 분류 **구현 182·부분 16·미구현 6·호스트 제공 12**는 제품 완성률이 아니다. [소스 범위](desktop-01230-source-status-20261206.md) · [격리 설치 후보](desktop-01230-package-candidate-20261206.md)

Desktop **0.122.0**·내장 확장 **0.273.0** 격리 설치 후보는 Enterprise 탭의 기존 Git 인증·SSH 직접 복제, Windows 긴 경로 체크아웃, 선택한 Maven 저장소의 외부 부모·BOM 검토, 명시적 Maven wrapper 빌드를 연결했다. 실제 비공개 Enterprise Java·Gradle 저장소를 복제했고 JDT가 다른 소스 루트의 메서드 선언을 반환했다. 소스 집중 시험은 Enterprise 탭·백엔드 **39/39**, Maven·Spring **20/20**, Java 작업 **35/35**, 긴 경로 **1/1**, 실제 JDT **1/1**이 통과했다. 설치본 파일 해시와 업데이트 메타데이터를 확인했으며 원본·설치본 동일 입력 수락은 P0 화면 **0/322**, 공급자 **0/357**, 선택 키맵 **0/400**, 별도 팝업 **0/14**다. 216행 분류 **구현 182·부분 16·미구현 6·호스트 제공 12**는 제품 완성률이 아니다. [소스 범위](desktop-01220-source-status-20261206.md) · [격리 설치 후보](desktop-01220-package-candidate-20261206.md)

Desktop **0.121.0**·내장 확장 **0.272.0** 격리 설치 후보는 첫 Maven 가져오기의 로컬 저장소 선택을 실제 JDT 클래스패스·선언 이동으로 확인하고 DataGrip 2026.3 Manage Columns 팝업을 `Ctrl+F12`·툴바·열 헤더에 연결했다. 선택한 기본 키 62개를 고정 Code OSS 소스에 대조해 선언 일치 40·명령 차이 4·조사 대기 18로 분류했고, 공식 문서의 추가 요구사항 137개 후보 묶음을 별도 원장에 정리했다. 집중 시험은 결과 그리드 **46/46**, Maven·로컬 복제 **8/8**, 실제 JDT **1/1**이 통과했다. 전체 오프라인 시험은 완료 전 중단했으며 VSIX 41개 파일과 Windows 격리 설치본 해시를 확인했다. 216행 기존 분류 **구현 182·부분 16·미구현 6·호스트 제공 12**는 제품 완성률이 아니다. 원본·설치본 동일 입력 수락은 P0 화면 **0/322**, 공급자 **0/357**, 선택 키맵 **0/400**, 별도 팝업 **0/14**다. [소스 범위](desktop-01210-source-status-20261205.md) · [격리 설치 후보](desktop-01210-package-candidate-20261205.md) · [후속 요구사항](requirements-successor-121.md)

Desktop **0.120.0**·내장 확장 **0.271.0** 격리 설치 후보는 DataGrip Services의 내부 세션 표시 설정과 Enterprise Clone의 부분 Gradle 가져오기 안내를 고쳤다. 빠른 문서·검색 팝업의 남은 UI 범위와 키맵의 과거 검증 기록도 구분했다. 통합 Workbench·Services 시험 **336/336**, 변경 병합 후 집중 시험 **83/83**, VSIX 41개 파일과 Windows 설치본 해시 검사가 통과했다. Maven 로컬 저장소 선택 실험은 실제 JDT 모델 가져오기에서 확인되지 않아 포함하지 않았다. 216행 분류는 **구현 182·부분 16·미구현 6·호스트 제공 12**이며, 원본·설치본 동일 입력 수락은 P0 화면 **0/322**, 공급자 **0/357**, 키맵 **0/400**, 별도 팝업 **0/14**다. [소스 범위](desktop-01200-source-status-20261205.md) · [격리 설치 후보](desktop-01200-package-candidate-20261205.md)

Desktop **0.119.0**·내장 확장 **0.270.0** 격리 설치 후보는 MySQL·MariaDB 세션 분배 모드와 중앙 Data Sources의 Options·Apply Changes, Firebird Basic 연결·탐색·콘솔 경로, Firebird General 폼 표시를 연결했다. 소유 MySQL·MariaDB에서 세션 연결 ID와 미커밋 트랜잭션 보존을, Firebird·Jaybird에서 제한된 연결·조회 7/7을 확인했다. 통합 소스·헤드리스 화면 시험 **360/360**, VSIX 41개 파일·Windows 설치 파일·격리 설치본 해시 검사가 통과했다. 제한된 중앙 어댑터는 12계열, 별도 MongoDB 1계열, 전용 경로 없음 38계열이다. 원본·설치본 동일 입력 수락은 선택 P0 화면 **0/322**, 공급자 **0/357**, 선택 키맵 **0/400**, 별도 제안 팝업 **0/14**이며, 216행 기존 분류 **구현 182·부분 16·미구현 6·호스트 제공 12**는 제품 동등성 수치가 아니다. [소스 범위](desktop-01190-source-status-20261205.md) · [격리 설치 후보](desktop-01190-package-candidate-20261205.md)

Desktop **0.118.0**·내장 확장 **0.269.0** 격리 설치 후보는 대형 Gradle 모델의 남은 상한을 64프로젝트 기준에 맞추고, Java·SQL `Ctrl+B` 중복 조건과 결과 그리드 사각형 선택 Revert를 수정했다. 집중 소스 시험 **83/83**, 실제 JDT LS의 합성 Maven·Gradle **각 31모듈 가져오기·마지막 모듈 정의 탐색**, VSIX 41개 파일·Windows 설치 파일·격리 설치본 해시 검사가 통과했다. 원본·설치본 같은 입력 수락은 선택 P0 화면 **0/322**, 공급자 **0/357**, 선택 키맵 **0/400**, 별도 보조 팝업 **0/14**다. 216행 기존 집계 **구현 182·부분 16·미구현 6·호스트 제공 12**와 공식 후보 **175개**는 제품 동등성 수치가 아니다. [소스 범위](desktop-01180-source-status-20261205.md) · [격리 설치 후보](desktop-01180-package-candidate-20261205.md) · [남은 화면 경로](p0-source-route-recheck-118.md)

Desktop **0.117.0**·내장 확장 **0.268.0** 격리 설치 후보는 Appearance의 체크 메뉴 팝업 유지 설정과 상단 네이티브 메뉴 반영, SQLite 콘솔의 생성 당시 데이터 소스 바인딩, Maven·Gradle Java 프로젝트 상한 64개를 연결했다. 통합 Workbench·메뉴 시험 **317/317**, SQLite·가져오기 집중 시험 **190건 통과·조건부 1건 건너뜀·실패 0건**, 확장 빌드와 VSIX·설치 파일·격리 설치본 해시 검사가 통과했다. 실제 설치본 메뉴 입력과 실제 JDT 31모듈 결과는 아직 확인하지 않았다. 선택 P0 화면 **0/322**, 공급자 **0/357**, 선택 키맵 **0/400**, 별도 보조 팝업 **0/14**, 216행 집계 **구현 182·부분 16·미구현 6·호스트 제공 12**와 공식 후보 **175개**를 유지한다. [소스 범위](desktop-01170-source-status-20261205.md) · [격리 설치 후보](desktop-01170-package-candidate-20261205.md)

Desktop **0.116.0**·내장 확장 **0.267.0** 격리 설치 후보는 Navigation Bar의 멤버 표시·프로필 저장, Basic 공급자 `Create Data Source`에서 사용자 JDBC 드라이버로 이어지는 진입점, Clone Safe Mode 뒤 신뢰 승인 시 Java 가져오기 대기 복원을 연결했다. 통합 Workbench **313/313**, 가져오기·Clone·빌드 집중 시험 **74/74**, DB 대화창 세션 시험 **32건**이 모두 통과했고 VSIX·설치 파일·격리 설치본의 내용 해시가 일치했다. 사용자 JDBC는 해당 Basic 공급자의 전용 지원이 아니다. 원본·설치본 같은 입력 검사는 잠금 해제 완료 통지 전이라 수행하지 않았다. 선택 P0 화면 **0/322**, 공급자 **0/357**, 선택 키맵 **0/400**, 별도 보조 팝업 **0/14**, 216행 집계 **구현 182·부분 16·미구현 6·호스트 제공 12**와 공식 후보 **175개**를 유지한다. [소스 범위](desktop-01160-source-status-20261205.md) · [격리 설치 후보](desktop-01160-package-candidate-20261205.md)

Desktop **0.115.0**·내장 확장 **0.266.0** 격리 설치 후보는 Gradle Create Test와 JUnit 5·TestNG 선택, Project Structure 의존성 목록, View의 Status Bar Widgets, Enterprise Clone의 검토 수 안내, 변경된 빌드 파일의 Maven·Gradle Reload를 연결했다. 집중 소스 시험 **65/65**, 통합 Workbench **311/311**, VSIX·설치 파일·격리 설치본 해시 검사가 통과했다. 전체 자동탐색 시험 한 번은 소유 MySQL fixture 준비가 시간 초과되어 중단했으므로 전체 통과로 세지 않았다. DataGrip 공급자 51개 계열의 현 소스 경로는 중앙 제한 11·별도 MongoDB 1·전용 경로 없음 39이며, 완성된 공급자나 설치본 수락 수가 아니다. Windows 잠금 해제 완료 통지 전이라 원본·설치본 같은 입력 검사는 없다. 선택 P0 화면 **0/322**, 공급자 **0/357**, 선택 키맵 **0/400**, 별도 보조 팝업 **0/14**, 216행 집계 **구현 182·부분 16·미구현 6·호스트 제공 12**와 공식 후보 **175개**를 유지한다. [소스 범위](desktop-01150-source-status-20261205.md) · [격리 설치 후보](desktop-01150-package-candidate-20261205.md) · [공급자 대조](datagrip-provider-source-audit-115.md)

Desktop **0.114.0**·내장 확장 **0.265.0** 격리 설치 후보는 Enterprise Gradle 가져오기에서 검토한 Java 소스 루트의 관찰을 완료 조건에 반영한다. 기존 Enterprise 사본의 Clone→Trust→Gradle 재생 시험에서 모듈 15개가 보여도 루트 **15/16**이면 가져오기를 보류했고, **16/16**에서 보류 기록을 해제했다. 가져오기 집중 시험 **31/31**, 실제 JDT 소스 shadow **1/1**이 통과했지만 실제 JDT 정의는 같은 루트 한 건이며 전체 Gradle 모델·모듈 간 Ctrl+클릭은 미검증이다. VSIX·Windows 설치 파일·격리 설치본의 내용 해시는 일치하며 원본·설치본 UI 입력 검사는 아직 없다. 기존 선택 P0 화면 **0/322**, 공급자 **0/357**, 선택 키맵 **0/400**, 별도 보조 팝업 **0/14**, 216행 집계 **구현 182·부분 16·미구현 6·호스트 제공 12**와 공식 후보 **175개**를 유지한다. [소스 범위](desktop-01140-source-status-20261205.md) · [격리 설치 후보](desktop-01140-package-candidate-20261205.md)

Desktop **0.113.0**·내장 확장 **0.264.0** 격리 설치 후보는 DataGrip Search Everywhere의 Database 탭에서 현재 MySQL/MariaDB 연결의 보이는 스키마를 최대 8개 선택해 검색하도록 연결했다. 종류 명령과 결과 열기는 선택 범위를 확인하고, 연결 변경이나 일부 스키마 누락 시 오래된 결과를 버린다. 소유 MySQL 8.4.13·MariaDB 11.4.8에서 선택 범위 검색을 확인했다. 통합 데스크톱 시험 **309/309**, 집중 시험 **42 통과·조건부 1건 건너뜀**, 선택 스키마 소스 시험 **23/23**이 통과했다. VSIX·Windows 설치 파일·격리 설치본의 내용 해시는 일치하며 원본·설치본 UI 입력 검사는 아직 없다. 기존 선택 P0 화면 **0/322**, 공급자 **0/357**, 선택 키맵 **0/400**, 별도 보조 팝업 제안 **0/14**, 216행 집계 **구현 182·부분 16·미구현 6·호스트 제공 12**와 공식 후보 **175개**를 유지한다. [소스 범위](desktop-01130-source-status-20261205.md) · [격리 설치 후보](desktop-01130-package-candidate-20261205.md)

Desktop **0.112.0**·내장 확장 **0.263.0** 격리 설치 후보에는 DataGrip Database 검색의 `/tables`·`/tables film` 같은 종류 명령과 Execute Routine의 제한된 함수 실행, 일반 JDT 완성 후보의 Enter·Tab 편집 차이를 연결했다. 소유 MySQL 8.4.13·MariaDB 11.4.8에서 종류 검색과 스칼라 함수 실행을 각각 확인했고, 기존 Enterprise 프로젝트 사본의 실제 JDT가 소스 루트 16개와 같은 루트의 메서드 정의를 반환했다. VSIX·Windows 설치 파일·격리 설치본의 내용 해시는 일치한다. 원본·설치본 동일 입력 수락은 기존 선택 P0 화면 **0/322**, 공급자 **0/357**, 선택 키맵 **0/400**이며 보조 팝업 제안은 별도 **0/14**다. 216행 집계 **구현 182·부분 16·미구현 6·호스트 제공 12**와 공식 후보 **175개**는 그대로이며 제품 완성률이 아니다. [이번 소스 범위](desktop-01120-source-status-20261205.md) · [격리 설치 후보](desktop-01120-package-candidate-20261205.md)

Desktop **0.111.0**·내장 확장 **0.262.0** 격리 설치 후보는 DataGrip Search Everywhere의 현재 MySQL/MariaDB 스키마 객체 검색·종류 필터, SQL 빠른 정의, IntelliJ 첫 Gradle 가져오기의 사용자 홈, Database Explorer의 데이터베이스·스키마·뷰 생성을 연결했다. 통합 데스크톱 시험 **305/305**는 DB 생성 변경 직전에 통과했고, 해당 변경의 집중 시험 **52 통과·1 조건부 건너뜀** 및 대화상자 시험 **1/1**이 뒤이어 통과했다. 소유 MySQL 8.4.13 두 회·MariaDB 11.4.8 한 회에서 세 객체 생성과 별도 연결 재조회가 통과했다. VSIX·설치 파일·격리 설치본의 내용 해시도 일치한다. 원본·설치본 동일 입력 수락은 기존 선택 P0 화면 **0/322**, 공급자 **0/357**, 선택 키맵 **0/400**이며 두 팝업의 제안 관문 **0/14**는 별도다. 216행 집계 **구현 182·부분 16·미구현 6·호스트 제공 12**는 제품 완성률이 아니다. [소스 범위](desktop-01110-source-status-20261205.md) · [설치 후보](desktop-01110-package-candidate-20261205.md) · [보조 화면 계약](datagrip-popup-screen-candidates-111.md)

Desktop **0.110.0**·내장 확장 **0.261.0** 격리 설치 후보는 IntelliJ Run Anything 목록의 Shift·Alt 클릭과 메인 툴바 우클릭의 `Add Action to Main Toolbar` 흐름을 연결했다. 공식 문서에서 새로 추린 후보 **175개**는 기존 같은 흐름 **69**, 후보 간 중복 **1**, 세부 계약 제안 **105**로 대조했다. 후보는 216행 기능표에 완료로 합산하지 않았다. 통합 데스크톱 시험 **304/304**, 후보 재생성·요구사항 집계 검사, VSIX·설치 파일·격리 설치본 해시 검사가 통과했다. Ctrl+클릭의 사용자 보고 실패 원인은 여전히 설치본 입력 추적 전에는 미확정이다. 원본·설치본 동일 입력 수락은 P0 화면 **0/322**, 공급자 **0/357**, 선택 키맵 **0/400**이다. 216행 집계 **구현 182·부분 16·미구현 6·호스트 제공 12**는 제품 완성률이 아니다. [소스 범위](desktop-01100-source-status-20261205.md) · [설치 후보](desktop-01100-package-candidate-20261205.md) · [후보 대조](official-candidate-reconciliation-132.md)

Desktop **0.109.0**·내장 확장 **0.260.0** 격리 설치 후보는 Clone 후 `Open project in` 설정과 DataGrip 기본 프로젝트의 `Attach`를 연결하고, SQL Server `Instance` 이름의 제한된 연결 경로를 추가했다. SQL Server는 실제 서버 접속과 원본의 선택 목록 UI를 아직 확인하지 않았다. 공급자 51개 중 소스 경로는 중앙 연결 11개·MongoDB 별도 1개·전용 경로 미발견 39개다. IntelliJ 공식 본문 **1,275/1,275개**, DataGrip 미연결 공식 주제 **474/474개**를 분류했다. 통합 집중 시험 **380/380**, 전체 오프라인 시험 **3,550 통과·318 건너뜀·실패 0건**, VSIX·설치 파일·격리 설치 내용 해시 검사가 통과했다. 원본·설치본 동일 입력 수락은 P0 화면 **0/322**, 공급자 **0/357**, 선택 키맵 **0/400**이다. 216행 집계 **구현 182·부분 16·미구현 6·호스트 제공 12**는 제품 완성률이 아니다. [소스 범위](desktop-01090-source-status-20261205.md) · [설치 후보](desktop-01090-package-candidate-20261205.md) · [공급자 범위](datagrip-provider-implementation-audit-109.md)

Desktop **0.108.0**·내장 확장 **0.259.0** 격리 설치 후보는 DataGrip의 JDBC Log Settings와 Introspector 진단 파일 메뉴를 연결했다. 소유 MySQL·MariaDB 서버에서 진단 파일을 각각 확인했고, MySQL JDBC 드라이버의 JUL 이벤트 100건과 카탈로그 성공을 확인했다. MariaDB 드라이버는 JUL 이벤트 5건을 냈지만 로깅을 끈 기준선에서도 카탈로그가 같은 `S1009`로 실패했다. 코드 검토에서 저장 MariaDB 프로필의 오표기와 수정된 JDBC 소스의 오래된 요약을 찾아 고쳤다. IntelliJ 공식 본문 **865/1,275**를 검토했고, DataGrip 미연결 공식 주제 **474/474**를 분류했다(466개 연결 제안·8개 적용 불가). 전체 로컬 오프라인 시험 **3,541 통과·317 건너뜀·실패 0건**은 마지막 JDBC 변경 전에 시작했고, 수정 후 집중 시험 **59/59**와 빌드·VSIX·격리 설치 해시 검사가 통과했다. 공개 PR #53의 소스 CI **10/10**과 Windows 오프라인 시험 **3,484 통과·347 건너뜀·실패 0건**도 통과했다. 원본·설치본 동일 입력 수락은 P0 화면 **0/322**, 공급자 **0/357**, 선택 키맵 **0/400**이다. 216행 집계 **구현 182·부분 16·미구현 6·호스트 제공 12**는 완성률이 아니다. [범위](desktop-01080-source-status-20261205.md) · [격리 설치 후보](desktop-01080-package-candidate-20261205.md) · [추가 화면 판정](datagrip-six-screen-source-delta-108.md)

Desktop **0.107.0**·내장 확장 **0.258.0** 격리 설치 후보는 DataGrip Notifications 도구창의 현재 세션 목록·지우기와 풍선 표시·위치 설정을 연결했다. 통합 집중 시험 **301/301**, 확장 빌드, VSIX·설치 파일·격리 설치본 해시 검사가 통과했다. 등록 0.59.0과 새 격리본의 Java Ctrl+클릭 제스처 소스 차이를 확인했지만 실제 실패 원인은 설치본 재현 전까지 미확정이다. IntelliJ 공식 고유 본문 검토는 **585/1,275**, DataGrip의 직접 요구사항 URL이 없던 문서는 **187/474**를 재대조했다. DataGrip 별도 화면 6개의 소스 판정은 제한된 전용 경로 **4·부분 0·전용 경로 미발견 2**다. 원본·설치본 동일 입력 수락은 P0 화면 **0/322**, 공급자 **0/357**, 선택 키맵 **0/400**이며 216행 집계 **구현 182·부분 16·미구현 6·호스트 제공 12**는 제품 완성률이 아니다. [소스 범위](desktop-01070-source-status-20261205.md) · [격리 설치 후보](desktop-01070-package-candidate-20261205.md) · [추가 화면 재대조](datagrip-six-screen-source-delta-107.md)

Desktop **0.106.0**·내장 확장 **0.257.0** 격리 설치 후보는 DataGrip `Code > Generate`와 단일 테이블·뷰의 `Generate POJOs.groovy` 경로를 연결했다. 수정 후 생성·탐색기·메뉴 시험 **39/39**, 로컬 전체 오프라인 **3,531 통과·317 건너뜀·0 실패**, 소유 MySQL 8.4.13·MariaDB 11.4.8 메타데이터→POJO 시험, JDK 25 컴파일과 격리 설치 파일 해시 검사가 통과했다. 전체 시험은 마지막 생성 보정 전에 시작했고 보정 경로를 별도 시험했다. IntelliJ 공식 고유 본문 검토는 **465/1,275**, DataGrip의 직접 요구사항 URL이 없던 문서는 **70/474**를 재대조했다. DataGrip 별도 화면 6개의 소스 판정은 제한된 전용 경로 **3·부분 1·전용 경로 미발견 2**다. 원본·설치본 동일 입력 수락은 P0 화면 **0/322**, 공급자 **0/357**, 선택 키맵 **0/400**이며 216행 집계 **구현 182·부분 16·미구현 6·호스트 제공 12**는 제품 완성률이 아니다. [소스 범위](desktop-01060-source-status-20261205.md) · [격리 설치 후보](desktop-01060-package-candidate-20261205.md) · [추가 화면 재대조](datagrip-six-screen-source-delta-106.md)

Desktop **0.105.0**·내장 확장 **0.256.0** 격리 설치 후보는 DataGrip Code Folding 설정, 이름 붙인 Scopes와 TODO 범위, File Colors의 활성 탭, DB 탐색기·결과 셀 Documentation 진입점을 추가했다. 통합 집중 시험 **388/388**, 로컬 전체 오프라인 시험 **3,521 통과·317 건너뜀·0 실패**, File Colors 보정 집중 시험 **5/5**, VSIX·설치 파일·격리 설치본 해시 검사와 공개 CI **10/10**이 통과했다. 기존 DataGrip 공식 문서 **557개** 본문 검토 원장을 요구사항과 대조해 직접 URL 연결 **83개**를 기록했다. 별도 화면 검토 후보 8개 중 **2개는 중복·6개는 추가 관찰 대상**이다. IntelliJ 공식 문서의 고유 본문 검토는 **325/1,275**로 늘었고 Ctrl+hover·클릭을 별도 수락 단계로 기록했다. DataGrip 기존 25개 화면 후보의 소스 판정은 제한된 전용 경로 **12·부분 9·전용 경로 미발견 4**다. 원본·설치본 동일 입력 수락은 P0 화면 **0/322**, 공급자 **0/357**, 선택 키맵 **0/400**, DataGrip 추가 25개 후보 **0/25**다. 216행 집계는 **구현 182·부분 16·미구현 6·호스트 제공 12**이며 제품 완성률이 아니다. [소스 범위](desktop-01050-source-status-20261205.md) · [격리 설치 후보](desktop-01050-package-candidate-20261205.md) · [DataGrip 후보 재대조](datagrip-ui-reference-source-delta-105.md) · [공식 문서 원장](datagrip-official-topic-overlay-20261205.md) · [IntelliJ 본문 검토](idea-official-body-review-overlay-105.md)

Desktop **0.104.0**·내장 확장 **0.255.0** 격리 설치 후보에는 IntelliJ 최근 프로젝트 원격 열기·위치 복구, DataGrip TODO 설정·도구창, SQL Documentation 도구창, MySQL/MariaDB `INSERT VALUES` 인레이 힌트를 연결했다. 통합 집중 시험 **358/358**, 로컬 오프라인 시험 **3,505 통과·317 건너뜀·0 실패**, 공개 CI **10/10**, VSIX·설치 파일·격리 설치본 해시 검사가 통과했다. 등록된 **0.59.0**에는 Java 전용 Ctrl+클릭 제스처 패치가 없고 격리 후보에는 있으나, 사용자 보고 전체 클릭 실패의 원인은 아직 확정하지 못했다. 원본·설치본 동일 입력 수락은 P0 화면 **0/322**, 공급자 **0/357**, 선택 키맵 **0/400**이다. DataGrip 추가 화면 후보 25개 중 소스 전용 경로 일부 **9**, 부분 **9**, 조사 범위에 경로 미발견 **7**로 갱신했고 IntelliJ 공식 주제의 중복 제거한 본문 검토는 **308/1,275**다. 216행 집계는 **구현 182·부분 16·미구현 6·호스트 제공 12**이며 제품 완성률이 아니다. [소스 범위](desktop-01040-source-status-20261205.md) · [격리 설치 후보](desktop-01040-package-candidate-20261205.md) · [DataGrip 후보 재대조](datagrip-ui-reference-source-delta-104.md) · [공식 본문 검토](idea-official-body-review-overlay-104.md) · [Ctrl+클릭 조사](java-ctrl-click-source-forensics-104.md)

Desktop **0.103.0**·내장 확장 **0.254.0** 격리 설치 후보는 IntelliJ Run Anything 중앙 팝업, 저장된 원본 화면에 따른 GitHub Enterprise 계정 미연결 패널, Settings의 업데이트 경로를 연결했다. 통합 집중 시험은 **317/317**, 업데이트·데스크톱 집중 시험은 **302/302** 통과했고 VSIX·설치 파일·격리 설치 파일 해시를 확인했다. 공개 CI **10/10** 작업과 Windows 오프라인 **3,424 통과·346 건너뜀·0 실패**도 확인했다. IntelliJ 화면 흐름 후보 28개와 DataGrip 후보 25개를 별도 조사 원장에 추가했으며, DataGrip 후보 12개는 조사한 소스 등록 범위에서 전용 경로가 없었다. 사용자 보고 Ctrl+클릭 실패 원인은 미확인이다. 원본·설치본 동일 입력 수락은 P0 화면 **0/322**, 공급자 **0/357**, 선택 키맵 **0/400**이며 등록 설치는 **0.59.0**이다. 216행 집계는 **구현 182·부분 16·미구현 6·호스트 제공 12**로 유지한다. [소스 상태](desktop-01030-source-status-20261205.md) · [격리 설치 후보](desktop-01030-package-candidate-20261205.md)

IntelliJ IDEA 2026.3 [공식 주제 목록](idea-official-topic-census-20261205.md)은 도움말 1,275개를 제목·분류 수준으로 확인하고 이전 UI Reference 본문 검토 283개를 연결했다. 기존 기능표의 직접 링크는 96개 주제에 닿는다. 이 수치는 미구현 기능 수나 원본 화면 관찰 결과가 아니다.

Desktop **0.102.0**·내장 확장 **0.253.0** 격리 설치 후보는 IntelliJ Run Anything 작업 경로·이름 붙인 HTTP 요청, Find/Replace in Files 대화창, DataGrip Editor Tabs 설정 진입, Enterprise Clone 후 Java 열기 인계와 Windows 폴더 잠금 재시도, CockroachDB 중앙 데이터 소스의 제한된 읽기 경로를 연결했다. 실제 Enterprise 얕은 복제와 관리형 Gradle/JDT의 메서드 선언 1건, 소유 CockroachDB 루프백 서버의 제한된 시험을 통과했다. 전체 오프라인 기준 시험은 **3,467 통과·317 건너뜀·0 실패**로 후속 보정 이전 결과다. Find/Replace와 HTTP 요청 변경 경합 보정 뒤 통합 집중 시험은 **307/307**, Enterprise 게시 보정 뒤 Git·화면 시험은 **333/333**, CockroachDB 동시 연결 보정 뒤 공급자 시험은 **5 통과·1 건너뜀**이었다. VSIX·설치 파일·격리 설치본 해시는 일치했다. 사용자 보고 Java Ctrl+클릭 실패 원인은 아직 확인되지 않았다. 원본·설치본 동일 입력 수락은 화면 **0/322**, 공급자 **0/357**, 선택 키맵 **0/400**이며 Windows 등록 설치는 **0.59.0**이다. 216행 집계는 **구현 182·부분 16·미구현 6·호스트 제공 12**로 유지한다. [소스 상태](desktop-01020-source-status-20261205.md) · [격리 설치 후보](desktop-01020-package-candidate-20261205.md)

Desktop **0.101.0**·내장 확장 **0.252.0** 격리 설치 후보는 IntelliJ Navigation Bar의 세 위치·`Alt+Home`, Clone 뒤 NetBeans 기존 소스 검토, DataGrip Apache Derby의 기존 Embedded DB 연결을 소스에 추가했다. 소유한 Gradle 2루트 JDT 정의 이동과 Derby 실DB 연결을 확인했다. 전체 오프라인 시험은 **3,455 통과·317 건너뜀·0 실패**, 후속 집중 시험은 **323/323 통과**했고 VSIX·설치본 해시 검사도 통과했다. 원본·설치본 동일 입력 수락은 화면 **0/322**, 공급자 **0/357**, 선택 키맵 **0/400**이며 Windows 등록 설치는 **0.59.0**이다. 216행 기능표 집계는 **구현 182·부분 16·미구현 6·호스트 제공 12**로 유지한다. [소스 상태](desktop-01010-source-status-20261205.md) · [격리 설치 후보](desktop-01010-package-candidate-20261205.md)

Desktop **0.100.0**·내장 확장 **0.251.0** 격리 설치 후보는 IntelliJ 기존 소스 가져오기의 Spring Frameworks 선택과 Project Structure 표시, Java `Ctrl+Q` 문서 팝업→도구창 전환, DataGrip 데이터 편집기 설정 세 가지를 실제 작업 경로에 연결했다. 전체 오프라인 시험은 **3,446 통과·317 건너뜀·0 실패**, 후속 집중 시험은 **440/440 통과**했고 VSIX·설치본 해시 검사도 통과했다. 원본·설치본 동일 입력 수락은 화면 **0/322**, 공급자 **0/357**, 선택 키맵 **0/400**이며 Windows 등록 설치는 **0.59.0**이다. 216행 기능표 집계는 **구현 182·부분 16·미구현 6·호스트 제공 12**로 유지한다. [소스 상태](desktop-01000-source-status-20261205.md) · [격리 설치 후보](desktop-01000-package-candidate-20261205.md)

Desktop **0.99.0**·내장 확장 **0.250.0** 격리 설치 후보는 IntelliJ Project 트리의 `.idea`·가져온 외부 라이브러리 목록, Project Options 키보드 이동, DataGrip 테이블 최초 연결 실패 시 중앙 탭 유지와 재시도를 소스에 추가했다. Ctrl+클릭 검사 도구의 잘못된 준비 조건도 수정했지만 앱의 클릭 실패 원인은 아직 확정하지 않았다. 소유 MySQL 8.4.13·MariaDB 11.4.8에서 실패 뒤 재연결과 편집·커밋이 각각 통과했다. 원본·설치본 동일 입력 수락은 화면 **0/322**, 공급자 **0/357**, 선택 키맵 **0/400**이다. 216행 기능표는 **구현 182·부분 16·미구현 6·호스트 제공 12**이며 전체 제품 완성률이 아니다. [소스 상태](desktop-0990-source-status-20261205.md) · [테이블 실패 경로](datagrip-connection-failure-central-tab-099.md)

Desktop **0.98.0**·내장 확장 **0.249.0** 격리 설치 후보는 Java Encapsulate Fields의 JDT 참조 수정·리뷰와 상속 안전 제한, 컴파일된 Java의 Bytecode Viewer, DataGrip Smart Keys 설정 세 가지를 연결했다. 전체 오프라인 시험은 **3,434 통과·317 건너뜀·0 실패**, 실제 JDT·JDK 집중 시험, VSIX·설치 파일·격리 설치본 해시 검사와 공개 GitHub Actions **8/8**이 통과했다. 원본·설치본 같은 입력 검증은 남아 있다. P1 소스 분류는 **범위 제한 8·부분 18·전용 경로 미발견 17·호스트 결과 미확인 7**이며 전체 제품 완성률이 아니다. 216행 기능표는 **구현 182·부분 16·미구현 6·호스트 제공 12**를 유지한다. 동일 입력 수락은 화면 **0/322**, 공급자 **0/357**, 선택 키맵 **0/400**이다. [소스 상태](desktop-0980-source-status-20261205.md) · [격리 설치 후보](desktop-0980-package-candidate-20261205.md) · [P1 소스 분류](p1-workflow-source-triage-096.md)

Desktop **0.97.0**·내장 확장 **0.248.0** 격리 설치 후보는 Java Implement/Override의 JDT 메서드 선택·리뷰와 저장하지 않은 버퍼 지원, DataGrip Quick Lists 설정·키맵·선택 팝업, Git 태그 생성·조회·푸시·삭제를 연결했다. 전체 오프라인 시험은 **3,420 통과·315 건너뜀·0 실패**였고, 통합 뒤 Java JDT·임시 Git 저장소 집중 시험, VSIX·설치 파일·격리 설치본 해시 검사와 공개 GitHub Actions **8/8**도 통과했다. 미확정 작업 흐름 138개의 소스 분류를 완료했지만, 이는 설치본 동등성 검증이 아니다. 216행 기능표는 **구현 182·부분 16·미구현 6·호스트 제공 12**를 유지하고, 원본·설치본 동일 입력 수락은 화면 **0/322**, 공급자 **0/357**, 선택 키맵 **0/400**이다. [소스 상태](desktop-0970-source-status-20261205.md) · [격리 설치 후보](desktop-0970-package-candidate-20261205.md) · [P1 소스 분류](p1-workflow-source-triage-096.md) · [P2/P3 소스 분류](p2-p3-workflow-source-triage-097.md)

Desktop **0.96.1**·내장 확장 **0.247.1** 격리 설치 후보는 DataGrip 프로젝트 분석의 Windows 짧은 경로 제외 조회와 임시 폴더 시험을 수정했다. 관련 소스 시험, VSIX·설치 파일·격리 설치본 해시 검사와 공개 GitHub Actions 8개가 통과했다. 기능 범위는 0.96.0과 같고 설치본 동일 입력 수락은 화면 **0/322**, 공급자 **0/357**, 선택 키맵 **0/400**이다. [수정 범위](desktop-0961-source-status-20261205.md) · [격리 설치 후보](desktop-0961-package-candidate-20261205.md)

Desktop **0.96.0**·내장 확장 **0.247.0** 격리 설치 후보는 Java 추가 자동완성 후보의 Enter·Tab 구분, 새 프로젝트 전용 설정, DataGrip 결과의 보조 창 모드와 SQL 프로젝트 분석을 소스에 연결했다. 관련 통합 시험·확장 빌드와 VSIX·설치 파일·격리 설치본 해시 검사가 통과했으나 공개 Windows 오프라인 CI는 경로 표기 시험 2건에서 실패했다. 216행 집계는 **구현 182·부분 16·미구현 6·호스트 제공 12**이며 전체 제품 목록이나 설치본 동등성 수치가 아니다. Windows 등록 설치는 **0.59.0**, 원본·설치본 동일 입력 수락은 화면 **0/322**, 공급자 **0/357**, 선택 키맵 **0/400**이다. [소스 범위](desktop-0960-source-status-20261205.md) · [격리 설치 후보](desktop-0960-package-candidate-20261205.md) · [전수조사](workflow-census-delta-096.md) · [P1 소스 재대조](p1-workflow-source-triage-096.md)

Desktop **0.95.0**·내장 확장 **0.246.0** 격리 설치 후보는 Run Anything의 `?`·`open`·명시적 터미널 명령 경로와 DataGrip 파일별 결과 전환의 편집 초안 보호를 소스에 추가했다. Java 반복 Ctrl+Space가 편집기 제안 목록을 쓴다는 사실을 기능 원장에 바로잡았고, Enter·Tab 편집 차이는 남겨 두었다. 관련 소스 시험, VSIX·설치 파일·격리 설치본 해시 검사가 통과했다. 216행 집계는 **구현 182·부분 16·미구현 6·호스트 제공 12**이며 제품 전체 목록이나 설치본 동등성 수치가 아니다. Windows 등록 설치는 **0.59.0**이고 원본·설치본 동일 입력 수락은 화면 **0/322**, 공급자 **0/357**, 선택 키맵 **0/400**이다. [소스 범위](desktop-0950-source-status-20261205.md) · [격리 설치 후보](desktop-0950-package-candidate-20261205.md)

Desktop **0.94.0**·내장 확장 **0.245.0** 격리 설치 후보는 DataGrip 헤더 도구창 이름·Explorer 툴바 전환과 JetBrains 사용자 키맵의 선언 이동 연결을 수정했다. 복수 선언 후보 팝업, Enterprise Clone→Java 가져오기, DataGrip 데이터 소스 7관문도 소스와 기존 Craft Anything CLI 기록으로 재점검했다. 실제 MySQL·MariaDB 중앙 데이터 소스 시험, 관련 소스 시험, VSIX·설치 파일·격리 설치본 해시 검사가 통과했다. 216행 집계는 **구현 182·부분 16·미구현 6·호스트 제공 12**이며 제품 전체 목록이나 설치본 동등성 수치가 아니다. Windows 등록 설치는 **0.59.0**이고 원본·설치본 동일 입력 수락은 화면 **0/322**, 공급자 **0/357**, 선택 키맵 **0/400**이다. [소스 범위](desktop-0940-source-status-20261205.md) · [격리 설치 후보](desktop-0940-package-candidate-20261205.md) · [데이터 소스 감사](datagrip-data-source-seven-gate-audit-094.md)

Desktop **0.93.0**·내장 확장 **0.244.0** 격리 설치 후보는 IntelliJ의 Maven·Gradle 첫 가져오기 설정, DataGrip SQL 파일별 편집기 결과 전환, IntelliJ 상단 설정 팝업을 소스에 연결했다. 기능표 216행의 표기 15개를 상세 원장에 맞춰 바로잡고 자동 대조를 추가했다. 관련 통합 소스 시험과 실제 MySQL·MariaDB Services 시험, 보관된 대형 Gradle 사본의 헤드리스 JDT 시험, VSIX·설치 파일·격리 설치본 해시 검사가 통과했다. 216행 집계는 **구현 182·부분 16·미구현 6·호스트 제공 12**이며 제품 전체 목록이나 설치본 동등성 수치가 아니다. Windows 등록 설치는 **0.59.0**이다. 원본·설치본 동일 입력 수락은 화면 **0/322**, 공급자 **0/357**, 선택 키맵 **0/400**이다. [소스 범위](desktop-0930-source-status-20261205.md) · [격리 설치 후보](desktop-0930-package-candidate-20261205.md) · [가져오기 원장](idea-import-flow-census-092.md)

Desktop **0.92.0**·내장 확장 **0.243.0** 격리 설치 후보는 IntelliJ 가져오기 **26개 흐름**을 별도 원장으로 대조하고, 일반 파일·`pom.xml` 열기와 Java 프로젝트 창 정책을 수정했다. View의 메인 메뉴 세 배치와 다섯 표시 모드, DataGrip SQL 문장별 독립 결과 영역을 연결했다. 관련 소스 시험 **399/399**, MySQL·MariaDB 실서버 세션 시험 **1/1**, 비공개 대형 Gradle 사본의 헤드리스 JDT 시험 **1/1**, VSIX·설치 파일·격리 설치본 해시 검사가 통과했다. 216행 기능표는 **구현 182·부분 16·미구현 6·호스트 제공 12**이며 이 216행만으로 제품 전체 기능을 다 셌다고 보지 않는다. 원본·설치본 동일 입력 수락은 화면 **0/322**, 공급자 **0/357**, 선택 키맵 **0/400**이다. [소스 범위](desktop-0920-source-status-20261205.md) · [격리 설치 후보](desktop-0920-package-candidate-20261205.md) · [가져오기 원장](idea-import-flow-census-092.md) · [View·팝업 원장](view-popup-route-census-092.md)

Desktop **0.91.0**·내장 확장 **0.242.0** 격리 설치 후보는 DataGrip Editor 내부 결과 한 개 표시와 Enterprise Clone의 하위 모듈 선택지를 소스에 연결했다. 인라인 그리드 초안과 하단 Output 로그의 소유를 분리했고, 접근 불가한 하위 모듈의 로컬 재현을 확인했다. 기능표는 **구현 182·부분 16·미구현 6·호스트 제공 12**다. 통합 소스 시험 **319/319**, 빌드, VSIX·설치 파일·격리 설치본 해시 검사가 통과했다. 사용자의 Enterprise 실패와 Java Ctrl+클릭 실패 원인은 아직 확정되지 않았고, 원본·설치본 같은 입력 수락은 화면 **0/322**, 공급자 **0/357**, 선택 키맵 **0/400**이다. [소스 범위](desktop-0910-source-status-20261205.md) · [격리 설치 후보](desktop-0910-package-candidate-20261205.md)

Desktop **0.90.0**·내장 확장 **0.241.0** 격리 설치 후보는 IntelliJ Advanced Settings의 편집기 탭 더블클릭, 제한된 Java 캐시 무효화, DataGrip 결과의 Services·Database Output 위치 선택을 소스에 연결했다. 기능표는 현재 Desktop에서 빠진 7행과 부분 동작 7행을 정정해 **구현 182·부분 15·미구현 7·호스트 제공 12**가 됐다. 관련 소스 시험 256개, Repair IDE 5개, 클린룸 CLI 합성·감시 시험 15개와 VSIX·설치본 해시 검사가 통과했다. 원본·설치본 같은 입력 수락은 화면 **0/322**, 공급자 **0/357**, 선택 키맵 **0/400**이며 사용자 보고 Ctrl+클릭 실패 원인은 미확정이다. [소스 범위](desktop-0900-source-status-20261205.md) · [격리 설치 후보](desktop-0900-package-candidate-20261205.md)

Desktop **0.89.0**·내장 확장 **0.240.0** 격리 설치 후보는 DataGrip의 선택한 SQL 파일 기준 Database Output 전환 설정을 실제 두 콘솔·결과 웹뷰에 연결했다. 통합 소스 시험 **315/315**와 VSIX·설치 파일·격리 설치물 무결성 검사가 통과했다. 후속 [클린룸 CLI 쌍 관찰 절차](clean-room-cli-paired-observation.md)의 합성 시험 9/9도 통과했다. Windows 등록 설치는 여전히 0.59.0이며 원본·설치본 같은 입력 수락은 화면 **0/322**, 공급자 **0/357**, 선택 키맵 **0/400**이다. [소스 범위](desktop-0890-source-status-20261205.md) · [설치 후보](desktop-0890-package-candidate-20261205.md)

Desktop **0.88.0**·내장 확장 **0.239.0** 격리 설치 후보는 원본 캡처와 대조한 IDEA·DataGrip Home 배치, 빈 Database Explorer의 빠른 선택 버튼, Enterprise SSH 복제 입력, Database Output 자동 열기 다섯 선택지를 소스에 연결했다. 관련 통합 시험 **272/272**와 VSIX·설치 파일·격리 설치물의 무결성 검사가 통과했다. [후속 컨트롤 감사](ui-control-route-audit-097.md)는 보이는 비활성·누락 진입점 15개를 선택해 남겼다. 실제 원본·설치본 동일 입력 수락은 화면 **0/322**, 공급자 **0/357**, 선택 키맵 **0/400**이다. [소스 범위](desktop-0880-source-status-20261205.md) · [설치 후보](desktop-0880-package-candidate-20261205.md)

[216행 최초 감사](feature-evidence-audit-092.md)의 `구현`·`delivery: none` 충돌 36건은 [행별 전달 주체 재판정](feature-delivery-reconciliation-093.md)에서 해소했다. [직접 파일 근거 재검토](feature-citation-reconciliation-095.md) 뒤 현재 충돌은 0건, 직접 소스 파일 미인용은 0건, 직접 테스트 파일 미인용은 호스트 제공 기능 12건, 공개 근거 경로 누락은 0건이다. 35행은 제한된 구현 상태를 유지했고 DG-075는 Desktop에서 다중 테이블 작업 흐름이 빠진 사실을 반영해 부분 구현으로 낮췄다. 파일 존재와 과거 설치본 시험 이름은 현재 제품 동등성 근거로 계산하지 않는다.

Desktop **0.87.0**·내장 확장 **0.238.0** 격리 설치 후보는 Project `Edit Scopes`의 범위 편집·저장·트리 필터와 DataGrip `Output and Results` 설정의 출력 타임스탬프를 연결했다. Edit Scopes는 제한된 작업공간 상대 경로 문법이며, Output and Results의 나머지 8항목은 아직 동작하지 않는다. 관련 통합 시험 **310/310**이 통과했고 VSIX·설치본의 파일 해시는 영수증과 일치한다. 원본·설치본 동일 입력 수락은 화면 **0/322**, 공급자 **0/357**, 선택 키맵 **0/400**이다. [소스 범위](desktop-0870-source-status-20261205.md) · [설치 후보](desktop-0870-package-candidate-20261205.md) · [Project 범위](idea-edit-scopes-source-091.md) · [DataGrip 설정 범위](datagrip-output-results-settings-source-091.md)

Desktop **0.86.0**·내장 확장 **0.237.0** 격리 설치 후보는 Project Options 11행 중 10행, Demo SQLite 원클릭 생성, 활성 SQL 편집기에 따른 Database Output 탭 전환을 소스에 연결했다. 비공개 Enterprise 사본의 Java 소스 루트 16개를 관리형 JDT가 인식했고 같은 루트의 실제 메서드 정의 한 건을 반환했다. 집중 시험은 **316개 통과·조건부 건너뜀 1개·실패 0개**, 공개 CI는 코드 커밋 기준 **8/8 통과**했다. VSIX·설치본 파일 해시는 영수증과 일치한다. `Edit Scopes`, Demo MySQL·PostgreSQL과 Cloud 진입, 결과 위치 설정, 전체 Gradle 모델·모듈 간 정의, 설치본 Ctrl+클릭은 남아 있다. 원본·설치본 동일 입력 수락은 화면 **0/322**, 공급자 **0/357**, 선택 키맵 **0/400**이다. [소스 범위](desktop-0860-source-status-20261205.md) · [설치 후보](desktop-0860-package-candidate-20261205.md) · [데모 서버 요구사항](datagrip-demo-mysql-postgresql-gap-091.md)

Desktop **0.83.0**·내장 확장 **0.234.0** 소스 후보는 Enterprise Clone 창에서 기존 Git Credential Manager 인증을 선택할 수 있게 하고, Java 선언 이동 실패 원인을 기존 상태 표시와 Setup 문제 영역에 연결했다. 원본·설치본의 동일 입력 수락은 여전히 0건이며 실제 Enterprise 복제와 사용자 프로젝트의 Ctrl+클릭 결과는 미검증이다. [소스 범위](desktop-0830-source-status-20261204.md) · [입력 대조 계획](ui-paired-next-input-plan-083.md)

Desktop **0.82.0**·내장 확장 **0.233.0** 격리 설치 후보는 DataGrip 중앙 데이터 소스 창에 HSQLDB 기존 파일과 로컬 서버의 제한된 읽기 경로를 추가했다. 실드라이버로 두 유형을 검사했으며 원본·설치본의 동일 입력 수락은 아직 0건이다. [소스 범위](desktop-0820-source-status-20261204.md) · [설치 후보](desktop-0820-package-candidate-20261204.md)

아래 216개 항목의 `구현`은 각 행에 적힌 **제한된 지원 범위**를 뜻한다. 현재 표시는 구현 178개, 부분 구현 21개, 미구현 6개, 호스트 제공 11개다. [Desktop 상태 정정](desktop-feature-status-reconciliation-099.md)에서 패키지 제외·부분 동작 14행을 바로잡았다. 추가 작업 흐름 184개 중 화면 계약 연결은 22개, 제한적 직접 소스 근거만 있는 항목은 24개, 두 근거가 없는 항목은 138개다. IntelliJ·DataGrip 원본과 Rocketbrain 설치본의 동일 입력 수락은 화면 **0/322**, DB 공급자 연결 **0/357**이다. 따라서 이 표의 구현 수를 제품 동등성 진행률로 읽으면 안 된다. 공급자 51계열 중 전용 중앙 경로 12계열과 MongoDB 별도 경로 1계열만 제한적으로 있다. Basic 21계열은 사용자 JDBC 드라이버 설정 진입이며 공급자별 전용 지원이 아니다. LocalDB 1계열은 설정 초안만 있고 Test·Apply가 차단된다. Complete 16계열에는 이름별 설정 경로가 없다. [작업 흐름 연결표](workflow-screen-traceability-050.json) · [공급자 경로 이전 조사](datagrip-provider-depth-recheck-135.json) · [LocalDB 보충](datagrip-localdb-setup-only-145.md)

Desktop **0.81.0**·내장 확장 **0.232.0** 격리 설치 후보는 DataGrip 활성 데이터 소스 이름 바로 옆의 `N of M` 배지를 독립 클릭 버튼으로 연결했다. 저장된 원본 화면은 배지의 위치와 안내 문구를 확인하지만 클릭 뒤 팝업은 보여 주지 않는다. 고정 Code OSS 트리 패치의 소스·컴파일 번들과 관련 시험 **258/258**, VSIX·설치 파일·격리 설치의 버전과 해시를 확인했다. 추가 작업 흐름 15개에 기존 소스의 부분 경로를 찾아 등록했으며 이는 새 기능 구현이나 설치본 동등성 수치가 아니다. DataGrip `Repair IDE`의 DB 모드 경로 부재도 기록했다. 원본·설치본 동일 입력 수락은 여전히 화면 **0/322**, 공급자 연결 **0/357**이다. [0.81 범위](desktop-0810-source-status-20261204.md) · [설치 후보](desktop-0810-package-candidate-20261204.md)

Desktop **0.80.0**·내장 확장 **0.231.0** 소스 후보는 Clone된 Maven 프로젝트의 소스 루트 미관찰을 완료로 오판하던 문제, 같은 Java 파일의 여러 편집기 경로 사이 정의 요청 혼선을 수정했다. Project 헤더에 관찰된 상위 옵션 세 항목을 연결하고 DataGrip의 소스 행 클릭과 스키마 선택 인라인 아이콘을 분리했다. 기존 비공개 대형 Gradle 사본의 헤드리스 JDT에서 프로젝트 15개·소스 루트 44개와 메서드 정의 응답 한 건을 관찰했고, 소스 루트 0개에서 실제 루트 관찰로 이어지는 가져오기 상태도 확인했다. 전체 오프라인 시험은 3,625건 중 3,310건 통과·315건 조건부 건너뜀·실패 0건이며 VSIX·설치 파일·격리 설치의 내용 해시가 일치한다. 공개 PR 코드 커밋의 CI 10개 작업도 통과했다. 등록 설치본의 Ctrl+클릭 전면 실패 원인은 미확정이며, 새 버전의 원본·설치본 동일 입력 대조는 아직 없다. [0.80 범위](desktop-0800-source-status-20261204.md) · [설치 후보](desktop-0800-package-candidate-20261204.md)

Desktop **0.79.0**·내장 확장 **0.230.0** 소스 후보는 Java 소스 인덱스의 Windows 경로 별칭 정의 이동, Enterprise Clone 후 소스 인덱스 상태 유지, 수동 설정 ZIP 구성요소 선택, 사용자 JDBC 드라이버의 승인 버전 선택을 연결했다. 관련 소스 시험은 Java 별칭 **8/8**, Clone·프로젝트 가져오기 **55/55**, 설정 ZIP **12/12**와 Workbench **229/229**, JDBC 버전 **28/28**이 통과했다. 같은 Apply에서 드라이버 버전 변경과 데이터 소스 재지정을 저장 전 거절하고, 다른 승인 버전의 Test는 새 JAR 승인 없이 실행한다. Gradle 부분 가져오기 회귀를 고친 뒤 관련 시험 **58/58**, 코드 커밋의 공개 CI **10/10**이 통과했다. [수정 후 0.79 설치 후보](desktop-0790-ci-fixed-candidate-20261204.md)의 VSIX·설치 파일·격리 설치 해시가 일치한다. 전체 Gradle 모델 가져오기, 원본·설치본 동일 입력과 실서버 버전 전이는 확인하지 않았다. 화면 수락 **0/322**, 공급자 연결 **0/357**이다. [0.79 범위](desktop-0790-source-status-20261204.md)

Desktop **0.78.0**·내장 확장 **0.229.0** 격리 설치 후보는 DataGrip의 `All Namespaces`와 `Data Sources and Drivers > Schemas` 선택, 첫 실행 VS Code 편집기 설정별 선택, Gradle 모델 실패 시 별도 캐시 JDT 소스 탐색을 연결했다. 탐색기 소스 시험 **42/42**, Schemas 관련 데스크톱 **226/226**·DB **53/53**과 일회용 MySQL·MariaDB 서버 시험, 설정 가져오기 **233/233**, 합성 2모듈 JDT 정의 이동·실패 복구 관련 **19/19**가 통과했다. 비공개 Enterprise 사본에서도 같은 모듈의 실제 호출 정의 이동과 원본 파일 무변경을 확인했다. Windows 경로 별칭 수정을 포함한 구현 커밋은 GitHub CI **8/8**이 통과했고, 새 VSIX·설치 파일·격리 설치본의 내용 해시는 일치한다. 다른 모듈 간 이동과 원본·설치본 화면 입력은 미검증이다. 화면 수락 **0/322**, 공급자 연결 **0/357**이며 사용자 환경의 전면 Java `Ctrl+클릭` 실패 원인은 미확정이다. [0.78 범위](desktop-0780-source-status-20261204.md) · [설치 후보](desktop-0780-ci-fixed-candidate-20261204.md)

Desktop **0.77.0**·내장 확장 **0.228.0** 격리 설치 후보에는 IntelliJ의 GitHub 계정 설정 세 로그인 경로와 Clone 창의 같은 서버 복수 계정 선택·프로젝트 기본 계정, DataGrip의 로컬 데이터 소스 템플릿과 MySQL·MariaDB 그리드 SQL 표현식, Java 정의 요청 거절 사유 진단을 연결했다. GitHub 백엔드 **53/53**, 전체 Workbench **222/222**, 템플릿 **32/32**, 그리드 단위·UI **14/14**와 소유 MySQL·MariaDB 각 **1/1**, Java 시작·정의 **23/23** 시험을 통과했다. VSIX·설치 파일·격리 설치의 내용 해시는 일치한다. 원본·설치본 동일 입력 대조는 아직 남아 있다. 화면 수락 **0/322**, 공급자 연결 **0/357**이며 사용자 환경의 전면 Java `Ctrl+클릭` 실패 원인은 미확정이다. [0.77 범위](desktop-0770-source-status-20261204.md) · [설치 후보](desktop-0770-package-candidate-20261204.md)

Desktop **0.76.0**·내장 확장 **0.227.0** 격리 설치 후보는 IntelliJ 빈 Home의 빠른 동작·설정 진입점, DataGrip 탐색기의 그룹 미지정 소스 위치, 테이블의 `Tx`·`DDL`·`SQL` 작업줄, MySQL·MariaDB 연결창의 `Add comment`를 연결했다. 잘못된 데이터 소스 입력을 Apply한 뒤에도 수정 전 초안을 보존한다. VSIX와 설치 파일·격리 설치의 내장 파일 해시는 일치한다. 비공개 대형 Gradle 프로젝트의 격리 오프라인 JDT 실행에서는 플러그인 미해결로 **전체 모델 가져오기에 실패**했고, 별도 단일 Java 파일의 심벌 요청만 응답했다. 실제 MySQL·MariaDB의 분산 DDL 복구 시험 한 사례는 처음 시간 초과로 실패했으나, 같은 사례 단독 네 번과 원본 통합 시험 11/11 재실행은 통과했다. 최초 실패 원인은 미확정이다. 현재 설치본과 원본의 같은 입력 수락은 화면 **0/322**, 공급자 연결 **0/357**이며 사용자 환경의 모든 Java `Ctrl+클릭` 실패 원인은 미확정이다. [설치 후보](desktop-0760-package-candidate-20261204.md) · [Home 범위](idea-home-actions-076-source.md) · [테이블 작업줄](datagrip-central-table-action-bar-source-scope-20261204.md) · [연결창 Comment](datagrip-data-source-comment-template-gap-20261204.md) · [Enterprise JDT 결과](enterprise-gradle-jdt-076-source.md)

Desktop **0.75.0**·내장 확장 **0.226.0** 소스 후보는 Enterprise Clone의 GitHub CLI 로그인과 불완전한 Gradle 모듈 검토·부분 Java 엔진 관찰을 연결했다. 실제 비공개 프로젝트 사본의 정적 검토는 Gradle 선언 **17개 중 존재 15개·누락 2개**, 소스·리소스 루트 후보 **31개**를 구분했다. 화면 없는 실제 Enterprise API 로그인과 저장소 목록 **65개** 조회가 통과했다. 전체 오프라인 시험 **3,223건 통과·315건 조건부 건너뜀·실패 0건**이며 VSIX·설치 파일·격리 설치 내용과 해시가 일치한다. 대형 프로젝트의 실제 Java 엔진 가져오기, Rocketbrain 설치본에서 Clone 버튼·Java `Ctrl+클릭`을 누른 결과, 원본과 설치본의 같은 조건 화면 수락은 확인되지 않았다. 화면 수락 **0/322**, 공급자 연결 수락 **0/357**이다. [설치 후보](desktop-0750-package-candidate-20261204.md) · [범위와 검증 경계](enterprise-import-gradle-cli-075-source.md)

이전 Desktop **0.74.1**·내장 확장 **0.225.1** 후보는 Project `Group Tabs`와 네 보기 전환, MySQL·MariaDB·PostgreSQL 비밀번호 저장 기간 네 가지, Java 엔진 설정 후 자동 시작 재시도를 연결했다. 격리 설치 해시 검사는 통과했지만 공개 CI는 10개 중 8개 통과·Windows 오프라인 2개 실패로 릴리즈하지 않았다. 실패한 테스트 조건은 후속 소스에서 고쳤다. 설치본 입력과 사용자 환경의 Java `Ctrl+클릭` 실패 원인 확인은 남아 있다. [이전 설치 후보](desktop-0741-package-candidate-20261204.md) · [Project 범위](idea-project-group-tabs-source-scope-20261204.md) · [비밀번호 기간 범위](credential-lifetime-scope-20261204.md)

Desktop **0.73.1**·내장 확장 **0.224.1**의 소스 후보는 Java `Ctrl+Alt+F7` 사용처 목록을 이동 가능한 팝업에 연결했다. 팝업 버튼의 Enter 충돌과 열기·닫기 경쟁 상태를 고쳐 통합 소스 시험 **264건 중 263건 통과·조건부 건너뜀 1건·실패 0건**이다. VSIX·설치 파일·격리 설치의 버전과 해시는 일치한다. Project `Space`의 원본·설치본 입력 도구는 준비했지만 실행 전이다. 같은 입력 화면 수락은 **0/322**, 공급자 연결 수락은 **0/357**이다. [설치 후보](desktop-0731-package-candidate-20261204.md) · [사용처 범위](idea-show-usages-floating-source-077.md)

Desktop **0.72.0**·내장 확장 **0.223.0**의 소스 후보에 Project `Space` 팝업, Search Everywhere Text → Find 필터 전달, PostgreSQL 그리드의 커밋 후 재조회를 합쳤다. 통합 소스 시험은 **278건 중 277건 통과·조건부 건너뜀 1건·실패 0건**이고 VSIX·설치 파일·격리 설치의 버전과 해시가 일치한다. 원본·설치본의 같은 입력 화면 수락은 **0/322**, 공급자 연결 수락은 **0/357**이다. [설치 후보](desktop-0720-package-candidate-20261204.md)

Search Everywhere의 Text → Find는 선택한 파일 종류·제외 폴더와 텍스트 검색 옵션을 넘겨 새 검색을 시작하도록 소스를 연결했다. 팝업의 결과 목록·선택 항목과 외부 라이브러리 범위는 그대로 전달하지 못하며 설치본 입력도 미검증이다. [범위와 시험](idea-search-everywhere-scope-source-20261203.md)

Java Project 트리의 `Space` 미리보기를 편집기 탭 대신 선택 행 근처의 임시 팝업에 표시하도록 소스를 연결했다. Esc·바깥 클릭·선택 변경으로 닫고 Open in Editor를 누를 때만 일반 탭을 연다. 원본 팝업의 정확한 위치·크기와 설치본 입력은 아직 대조하지 않았다. [범위와 시험](idea-project-preview-popup-source-20261203.md)

PostgreSQL 별도 승인형 단일 셀 그리드는 커밋 뒤 같은 탭에서 새 서버 스냅샷을 읽도록 고쳤다. 행이 그 사이 바뀌거나 사라졌을 때와 재조회가 실패했을 때를 다른 결과로 표시한다. 기존 커밋·롤백 경로는 소유 PostgreSQL 서버에서 다시 통과했지만 새 화면 입력은 아직 검증하지 않았다. [범위와 시험](postgresql-grid-refresh-076-source.md)

0.71.0 후속 P0 소스 재감사에서 Main Menu, Run 분리 창, Enterprise SSO 안내, PostgreSQL 비밀 저장 변경을 46개 선택 화면과 대조했다. 화면 판정은 제한적 경로 **13개**, 부분 경로 **33개**, 미평가 **0개**로 유지했다. 원본 관찰 색인은 46개 중 **21개**에 범위가 좁은 관찰 문서를 연결하고 25개는 미연결이다. 원본·설치본 수락은 화면 **0/322**, 공급자 연결 **0/357**이다. [재감사 근거](p0-source-reaudit-076.md) · [관찰 색인](p0-original-evidence-index-054.json)

Desktop **0.71.0**·내장 확장 **0.222.0**의 소스 후보에 Main Menu 검색·아이콘, Run 분리 창, GitHub Enterprise SSO 오류 안내를 합쳤다. 관련 통합 시험 **247/247**, 확장 VSIX와 격리 설치 파일의 내용·해시가 통과했다. 원본·설치본의 같은 입력 화면 수락은 **0/322**, 공급자 연결 수락은 **0/357**이다. [설치 후보](desktop-0710-package-candidate-20261204.md)

GitHub Enterprise 가져오기에서 API의 SSO 승인 요구와 불완전한 저장소 목록, Git 복제의 SAML SSO 오류를 별도 원인으로 안내하도록 소스에 연결했다. 계정·저장소 주소와 오류 원문은 화면에 반환하지 않는다. 실제 사용자 서버에서의 실패 원인은 아직 확인하지 않았다. [범위와 시험](enterprise-sso-import-075-source.md)

0.74 요구사항 감사에서 Java 선언 이동의 화면 후보를 선택 화면 `P0-SCREEN-046`으로 연결했다. 기본 기능 216개, 작업 흐름 184개, 선택 화면 46개·322관문이다. 새 화면의 소스 경로는 일부만 연결된 것으로 판정해 현재 전체 소스 판정은 제한적 경로 13개·부분 경로 33개·미평가 0개다. Ctrl+호버 링크·후보 팝업·취소·오류·이동·재시작의 일곱 결과를 같은 프로젝트에서 원본과 설치본에 입력해 대조해야 한다. 계약과 소스 판정만으로 Ctrl+클릭 실패가 해결된 것은 아니며 동일 조건 수락은 화면 **0/322**, 공급자 연결 **0/357**이다. [화면 계약](p0-screen-contracts-round9-20261204.md) · [소스 판정](p0-source-gap-audit-20261202.json) · [연결표](workflow-screen-traceability-050.json)

0.74 Run 소스 후보는 다섯 View Mode를 확장 호스트의 실제 실행 상태와 연결했다. Undock·Float·Window에서 출력 갱신, Stop/Rerun, 창 상태 복원과 실패 시 도킹 복귀를 합성 시험으로 확인했다. 원본과 설치본의 같은 입력 화면 수락은 여전히 **0/322**다. [범위와 시험](run-view-mode-detached-074-source.md)

Main Menu 사용자 지정의 Add Action에 검색·등록 메뉴 범주 탐색을 넣고, 내장 아이콘 선택이 실제 메뉴·재시작 상태에 반영되도록 소스에 연결했다. 전체 JetBrains 액션 트리와 사용자 PNG/SVG 아이콘 Browse, 원본·설치본 화면 입력 검증은 남아 있다. [범위와 시험](main-menu-customization-074-source.md)

0.72 소스 작업에서 Main Toolbar의 Add Action 후보를 Java 27개·DB 24개·공통 9개로 넓히고 검색·범주 표시와 순서·아이콘·복원을 연결했다. Database Explorer는 다섯 View Mode의 실제 트리 배치·창 상태 복원 경로를 추가했다. 당시 Run은 도킹 두 모드만 연결하고 나머지 세 모드는 비활성화했다. 합친 Workbench 시험 **191/191**과 빌드, Desktop **0.70.0**·내장 확장 **0.221.0**의 패키지·격리 설치 해시가 통과했다. 확장된 46개 화면의 동일 조건 수락은 **0/322**, 공급자 연결 수락은 **0/357**이다. 지정된 자격 증명 파일에서 GHE 인증 조합을 확인하지 못해 실제 원격 가져오기는 실행하지 않았다. [View Mode·Toolbar 계약](p0-viewmode-toolbar-contract-071.md) · [Enterprise 헤드리스 점검](enterprise-headless-audit-20261204.md) · [설치 후보](desktop-0700-package-candidate-20261204.md)

0.73 소스 후보는 PostgreSQL 중앙 데이터 소스 창에서 비밀번호 `Never`·`Forever`를 실제 비밀 저장소에 연결했다. Test·Apply·취소·재연결·삭제를 소스 시험으로 검증했고, 소유 PostgreSQL 17.12 서버에서 Test→Forever 저장→재연결→Never 삭제가 통과했다. 설치본과 원본의 같은 입력 검증은 남아 있다. [범위와 시험](postgresql-password-073-source.md) · [실서버 근거](postgresql-password-074-live.md)

0.71 소스 감사에서 Java Ctrl+클릭의 등록 설치본 0.59.0과 격리 후보 0.68.0의 제스처 코드 차이를 확인했지만 사용자 환경의 실패 원인은 확정하지 않았다. Enterprise 계정의 대형 저장소 목록은 페이지 조회와 Clone 창의 `Load more`를 소스에 연결했고, `View > Appearance > Main Menu`의 두 배치 선택을 Settings의 저장 상태와 연결했다. MySQL/MariaDB 테이블·뷰의 `Object Actions > Drop…` 중앙 창과 보호된 실행 경로도 추가했고, 일회용 MySQL·MariaDB 서버에서 각각 통과했다. Desktop **0.69.0**·내장 확장 **0.220.0**의 패키지와 격리 설치 해시를 확인했고 오프라인 시험 3,147건이 통과했다. 원본과 최신 설치본을 같은 조건으로 누른 화면 수락은 여전히 **0/315**, 공급자 연결 수락은 **0/357**이다. [이번 공백 대조](source-audit-071.md) · [Ctrl+클릭 소스 조사](java-ctrl-click-source-audit-20261204.md) · [Enterprise 페이지 조회](enterprise-repository-pagination-071-source.md) · [Confirm Drop 범위](confirm-drop-071-source.md) · [실제 DB 검증](confirm-drop-071-live.md) · [View Mode·Toolbar 계약](p0-viewmode-toolbar-contract-071.md) · [설치 후보](desktop-0690-package-candidate-20261204.md)

0.70 요구사항 원장에 Java 선언 이동의 독립 작업 흐름과 Ctrl+호버·클릭·복수 대상 화면 후보를 추가했다. 기능 주제 216개, 작업 흐름 184개, 선택 화면 45개·315관문이다. P0 흐름 하나는 아직 선택 화면 계약이 없다. NetBeans Ant 프로젝트의 기존 Java 소스 열기, Eclipse Workspace의 선택 프로젝트 가져오기, Java 프로젝트 분석의 상태바→Processes, DataGrip 중앙의 사용자 JDBC 드라이버·별도 데이터 소스는 소스 후보로 연결했다. Desktop 0.68.0·내장 확장 0.219.0 격리 설치물의 해시를 확인했다. 원본과 Rocketbrain 설치본을 같은 조건으로 입력한 수락은 화면 0/315, 공급자 연결 0/357이다. [연결표](workflow-screen-traceability-050.md) · [NetBeans 범위](netbeans-ant-open-070-source.md) · [Eclipse 범위](eclipse-workspace-import-070.md) · [프로젝트 분석 범위](idea-project-analysis-070-source.md) · [사용자 JDBC 범위](datagrip-custom-jdbc-070-source.md) · [설치 후보](desktop-0680-package-candidate-20261204.md)

Desktop 0.67.0·내장 확장 0.218.0 격리 설치 후보는 Enterprise 가져오기 실패를 계정·자격 증명·목록/검색·Git 복제·프로젝트 열기·Java 가져오기로 구분하고, Clone 화면에 허용된 단계·범주만 표시한다. JDT 정의 공급자의 준비 전후 요청 전달은 소스 시험으로 확인했다. 권한 있는 대형 Spring 프로젝트의 별도 사본을 마련해 추적 파일 4,072개·주 Java 파일 626개·실제 메서드 호출 후보 1개를 포함한 사전 검사를 통과했다. VSIX·설치 파일·격리 설치의 버전과 해시를 확인했으나 원본 IntelliJ·Rocketbrain 설치본에서 Clone·Ctrl+클릭을 같은 조건으로 누른 결과는 아직 없다. 화면 0/315, 공급자 연결 0/357 관문 그대로다. [가져오기 진단 범위](enterprise-clone-diagnostics-069-source.md) · [설치 후보 기록](desktop-0670-package-candidate-20261204.md) · [Java 프로필 조사](java-ctrl-click-profile-forensics-20261203.md)

2026-12-04 공식 문서 역대조로 IntelliJ 프로젝트 분석과 DataGrip 사용자 JDBC 드라이버 관리의 작업 흐름 2개를 추가했다. 현재 기능 주제 216개, 작업 흐름 183개, 선택 화면 45개·315관문이다. Eclipse·NetBeans·GitLab·Cursor·Windsurf 가져오기 분기와 DataGrip TODO·플러그인 CLI·진단·Smart Keys 등 빠진 출처/분기를 보완했다. 이는 요구사항 기록이며 구현·설치본 동등성 완료가 아니다. 원본과 Rocketbrain을 같은 조건으로 입력해 완료한 관문은 화면 0/315, 공급자 연결 0/357이다. [역대조 결과](requirements-crosswalk-068.md)

0.67 요구사항 감사에서는 당시 원장의 미정리 작업 흐름 159개 중 기존 후보 18개를 제외한 141개를 63개 계열의 일곱 관문과 흐름별 관찰 사례로 구체화했다. 이는 원본에서 확인할 질문이며 기능 구현이나 설치본 동등성 판정이 아니다. 선택 화면 45개·315관문과 DB 공급자 51계열·357관문의 동일 조건 설치본 완료는 각각 0/315, 0/357이다. [관찰 계약 후보](workflow-contract-candidates-067.md)

Desktop 0.66.0·내장 확장 0.217.0 설치 후보는 DataGrip Directory Mappings의 Add·Edit·Remove와 미등록 Git 루트의 Ignore·Unignore를 Settings Apply/OK·Cancel에 연결한다. 첨부된 디렉터리만 대상으로 하고, 오래된 초안·동시 저장·모드/신뢰/첨부 변경을 거부하며 실패한 저장을 복구한다. 전체 오프라인 소스 시험은 3,402건 중 통과 3,088건·건너뜀 314건·실패 0건, GitHub CI는 8/8 통과했다. 격리 설치물 해시를 확인했으나 원본·설치본 동일 조건 검증은 0/315 화면·0/357 공급자 연결로 남아 있다. [설치 후보 기록](desktop-0660-package-candidate-20261204.md) · [소스 범위](datagrip-directory-mappings-066-source.md)

Desktop 0.65.0·내장 확장 0.216.0 설치 후보는 Java 정의 공급자를 디버거·리팩터링·도구 초기화보다 먼저 등록하고, 보조 Quick Definition 명령 등록 실패만 기록하며 Java 활성화를 계속한다. DataGrip 빈 `default` 프로젝트는 Clone 후 Don't Open으로 남긴 디렉터리를 Files에 붙이면 Directory Mappings에서 명시적으로 Git Add할 수 있다. 분리·재첨부와 비동기 모드·신뢰 변경을 처리한다. 집중 시험 222건과 격리 설치물 해시를 확인했지만 사용자의 전면 Ctrl+클릭 실패와 Enterprise 가져오기 오류의 원인은 아직 설치본에서 재현하지 못했다. [설치 후보 기록](desktop-0650-package-candidate-20261204.md) · [Java 등록 범위](java-definition-registration-065-source.md) · [DataGrip Clone 범위](datagrip-default-clone-mapping-065-source.md)

Desktop 0.64.0·내장 확장 0.215.0 설치 후보는 Settings > Keymap에서 로컬 IntelliJ IDEA·DataGrip 프로필이나 내보낸 설정 ZIP의 사용자 지정 단축키를 미리 보고 선택 적용한다. 명시된 Windows 단일 키 조합과 대응 명령 5개로 범위를 제한한다. 기존 사용자 단축키가 있는 명령, 충돌 키, 변경된 원본은 적용하지 않으며 실패 시 이번 적용분을 되돌린다. Gradle 원격 시험용 의존성 5개는 출처·해시를 고정한 오프라인 표본으로 만들고, Maven 원격 시험은 성공한 의존성 준비 결과만 CI에 캐시한다. 소스 시험과 격리 설치물 해시를 확인했으며 원본·설치본 동일 입력 수락은 0/315 화면·0/357 공급자 연결이다. Enterprise 가져오기 소스 103건 시험에서는 사용자 환경의 실패 원인을 특정하지 못했다. [설치 후보 기록](desktop-0640-package-candidate-20261204.md) · [키맵 범위](jetbrains-keymap-import.md) · [Enterprise 감사](enterprise-import-headless-audit-20261204.md)

Desktop 0.63.0·내장 확장 0.214.0은 격리 설치의 Workbench·확장 해시를 확인했다. GitHub PR #47의 `3e136529`에서 CI 10개가 모두 통과했다. 원본·설치본의 동일 입력 수락은 0/315 화면·0/357 공급자 연결이다. [설치 후보 기록](desktop-0630-package-candidate-20261204.md)

0.63 소스 후보는 기존 소스 마법사에서 모듈 간 의존성을 선택해 JDT 프로젝트 참조를 만들고, 실제 JDT LS에서 다른 모듈의 메서드 선언 이동을 확인했다. DuckDB 저장 연결은 스키마·테이블·열 계층과 공용 읽기 전용 결과 탭으로 이어진다. 원본·설치본의 동일 입력 대조는 아직 없다. [모듈 범위](existing-sources-module-dependencies-063-source.md) · [DuckDB 범위](datagrip-duckdb-central-explorer-063-source.md)

Desktop 0.62.0·내장 확장 0.213.0은 격리 설치에서 Workbench·확장 해시를 확인했다. GitHub CI는 Maven Central 429가 난 초기 실행 뒤 제한된 재실행에서 10개 작업 모두 통과했다. 원본·설치본의 동일 입력 수락은 여전히 0/315 화면·0/357 공급자 연결이다. [설치 후보 기록](desktop-0620-package-candidate-20261204.md)

0.62 당시 소스 후보는 DuckDB를 중앙 데이터 소스의 Test·Apply·Cancel과 저장 연결의 읽기 전용 쿼리에 연결했다. 저장 연결은 Database Explorer에서도 열 수 있고, 다른 연결로 바뀐 편집기의 실행은 거부한다. 실제 DuckDB 1.5.6 파일의 Test→Apply→SELECT가 통과했으며, 스키마 계층·공용 결과 탭은 뒤이은 0.63 소스에서 연결했다. 설치본 대조는 남아 있다. 공급자 51종은 중앙 연결 8종·별도 연결 1종·공급자별 경로 없음 42종이다. [0.62 공급자 원장](datagrip-provider-source-matrix-062.md) · [0.63 공급자 원장](datagrip-provider-source-matrix-063.json)

0.62 소스 후보는 JetBrains 설정 프로필 탐색과 내보낸 ZIP 선택을 첫 실행·수동 Import Settings에 연결했다. 기본 코드 스타일의 들여쓰기 두 항목만 미리보기와 선택 적용을 지원한다. 원본과 설치본의 같은 조건 화면 검증은 없으며, 전체 가져오기 동등성은 아직 아니다. [범위](first-run-jetbrains-settings-062-source.md)

0.59 소스 후보는 JDT가 열어 준 라이브러리 클래스 문서 내부의 정의 이동 경로를 연결했다. 실제 JDT LS에서 `jdt://contents` 호출의 선언 응답과 회귀 시험을 확인했다. 설치본 Ctrl+클릭 및 사용자 프로필의 전면 실패는 아직 대조하지 않았다. [범위](java-library-definition-059-source.md)

0.58 [IntelliJ 프로젝트 가져오기 재점검](idea-import-gap-review-058.md)은 공식 2026.3 단계와 현재 소스를 대조해 Enterprise Clone→Open, 일반 소스 마법사, 모델·JDK·신뢰·첫 설정 가져오기의 남은 범위를 기록했다. 이번 기록은 화면 입력이나 설치본 동등성 수락이 아니다.

0.58 통합 설치 후보는 DataGrip `default`와 로컬 프로젝트의 중앙 데이터 소스 메타데이터를 프로젝트별 파일에 보존한다. 기존 연결 정보는 최초 진입 때 복사하며, MySQL/MariaDB 암호는 프로젝트별로 다시 입력해야 한다. 프로젝트 전환·재시작과 저장 충돌의 헤드리스 시험, 설치 파일의 격리 설치·해시 확인을 마쳤고, 원본·설치본 동일 조건 수락 **0/315**는 유지한다. [범위](datagrip-project-sources-058-source.md) · [패키지 기록](desktop-0580-package-candidate-20261204.md)

0.57 H2 중앙 데이터 소스에 Remote(loopback), 기존 Embedded 파일, 제한된 URL only를 연결했다. 사용자가 지정한 JDBC JAR와 H2 DB를 각각 승인하며, Test·Apply·Cancel, 탐색기와 제한된 읽기 전용 SELECT를 제공한다. 소유 DB의 세 경로에서 실제 JDBC 조회가 통과했다. In-memory는 지속 작업자 부재로 비활성화했다. 원본·설치본 같은 조건 검증은 없어 공급자 관문 **0/357**을 유지한다. [범위](h2-central-provider-source-057.md) · [단계 원장](datagrip-provider-source-matrix-057.md)

0.57 통합 설치 후보는 DataGrip `default` 프로젝트의 파일 기반 첨부 목록과 H2 중앙 데이터 소스 제한 경로를 추가했다. 설치 파일의 격리 설치와 해시를 확인했으며 설치본·원본의 동일 조건 화면 입력은 아직 수락하지 않았다. [패키지 기록](desktop-0570-package-candidate-20261204.md) · [첨부 목록 기록](datagrip-default-project-057-source.md) · [H2 기록](h2-central-provider-source-057.md)

0.56 통합 설치 후보는 Desktop `0.56.0`·내장 확장 `0.207.0`으로 패키징하고 격리 설치 파일의 Workbench·확장 해시를 확인했다. 통합 집중 시험 245건이 통과했지만 GUI 입력과 원본·설치본 동일 조건 수락은 아직 없다. [패키지 기록](desktop-0560-package-candidate-20261204.md)

0.57 [DataGrip `default` 프로젝트의 파일 기반 첨부 목록](datagrip-default-project-057-source.md)은 폴더 없는 창의 Files 트리에 첨부 디렉터리와 기존 스크래치·콘솔 파일을 묶고, Attach/Detach와 재시작 복원을 소스로 연결한다. 데이터 소스 소유권과 원본·설치본 동일 조건 검증은 남아 있어 화면 수락 **0/315**는 그대로다.

0.56 소스 후보는 DataGrip의 폴더 없는 가상 `default`에서 Alt+Backtick을 VCS Operations로 연결한다. 팝업은 폴더 부재를 알리고 New/Open Project로 이동하며 Enable Version Control Integration은 실행하지 않는다. 실제 기본 프로젝트 저장 구조와 원본·설치본 키 입력 대조는 남아 있다. [범위](datagrip-default-vcs-056-source.md)

0.56 [JetBrains 설정 가져오기 소스 후보](first-run-jetbrains-exported-style-056.md)는 첫 실행의 JetBrains IDEs 선택에서 사용자가 내보낸 EditorConfig를 직접 고르고, 지원하는 전역 들여쓰기·줄 끝 항목을 검토·선택해 적용한다. 실제 이전 IDE 프로필 전체 가져오기는 아직 없다. 원본·설치본 동일 조건 수락 **0/315**는 유지한다.

0.56 소스 후보는 IntelliJ `File > Cache Recovery > Repair IDE`와 `File > Invalidate Caches` 진입점을 연결했다. 프로젝트 갱신, 검토 후 현재 Java 작업공간 인덱스 재구축, 선택한 Maven·Gradle·Eclipse 프로젝트 재동기화에 단계별 중단·오류 재시도가 있다. 전체 프로젝트 캐시 삭제와 파일 단위 복구는 아직 지원하지 않는다. 소스 화면 판정은 제한 경로 13개·부분 경로 32개·경로 없음 0개로 바뀌었지만 원본·설치본 동일 조건 검증은 0/315다. [범위](idea-repair-ide-source-056.md)

0.55 통합 설치 후보는 Desktop `0.55.0`·내장 확장 `0.206.0`으로 패키징했다. 소스 집중 시험 291건과 패키지 파일 검사는 통과했지만 사용자 설치본과 원본 제품의 동일 조건 수락은 아직 없다. [패키지 기록](desktop-0550-package-candidate-20261204.md)

0.55 [DataGrip Git 활성화 경합 수정](datagrip-git-enablement-race-055.md)은 Git 확장 대기 중 신뢰 철회·폴더 닫힘·모드 전환 후 `git init`이 실행되던 소스 결함을 막고, 저장 대기 중 프로젝트가 닫히면 매핑을 복원한다. 원본·설치본 동일 조건 검증은 하지 않았으며 화면 수락 **0/315**는 그대로다.

0.55 기존 프로젝트의 외부 Maven·Gradle·Eclipse 모델 선택을 신뢰·창 선택·Java 동기화 경로로 연결했다. 복수 모델의 명시적 선택과 변경 감지를 소스 시험으로 확인했고, Clone 뒤 다른 창에서 계속되는 Java 가져오기 상태를 Java Projects에 표시한다. 원본·설치본의 같은 조건 완주는 미검증이다. [범위](idea-external-model-import-source-055.md)

0.55 DataGrip 첫 실행 소스 후보에서 Java·DataGrip의 설정 선택 완료 값을 분리했다. 새 프로필에서 Java를 먼저 건너뛰어도 Database 모드의 Import Settings가 나타나고, DataGrip 완료 뒤 빈 창의 프로젝트 위젯은 `default`, 중앙 표면은 Welcome to DataGrip으로 식별한다. 기존 완료 프로필은 재설정하지 않는다. 이 기본 문맥은 파일 기반 프로젝트가 아니며 이전 DataGrip 설정 가져오기·설치본 동등성은 미검증이다. [범위](datagrip-first-run-055-source.md)

0.55 소스 후보는 Alt+Backtick을 Git 저장소가 없는 프로젝트에서도 VCS Operations 팝업에 연결한다. IntelliJ와 DataGrip 모드에서 활성화 대화창·Directory Mappings로 이동하고, DataGrip에서는 확인 후 선택한 프로젝트 폴더에만 Git을 초기화한다. Git/Commit 명령은 저장소가 열려 있을 때만 선택된다. [소스 범위와 남은 대조](vcs-operations-source-055.md). 원본·설치본의 같은 조건 완료는 0/315 화면 관문 그대로다.

0.54 소스 감사에서 IntelliJ용 `P0-SCREEN-043`에 DataGrip 전용 VCS 매핑 구현을 잘못 연결한 기록을 고쳤다. 별도 Java 모드의 Git 활성화·매핑·Git/Commit 결과 경로를 추가했지만 원본 화면과 아직 같지 않아 부분 구현이다. DataGrip의 독립 VCS 설정은 [별도 후보](datagrip-vcs-mapping-candidate-054.json)로 추적한다. 당시 [원본 관찰 색인](p0-original-evidence-index-054.json)은 20개 화면에 범위를 한정한 관찰 문서를 연결하고 25개를 미연결로 남겼다. 설치본의 원본 대비 동일 조건 완료는 여전히 0/315관문이었다. [수정 근거](p0-source-round9-050.md)

0.53 [미정리 흐름 계열 분류](workflow-family-census-053.md)는 0.52 후보 18개를 제외한 141개를 IDEA 105개·DataGrip 36개로 빠짐없이 배치했다. 관련 화면은 관찰 대상일 뿐 기능 검증이 아니다. [키맵 현재 경계](keymap-parity-census-053.md)는 과거 400쌍의 연결 기록과 현재 0.51 설치본 입력·결과 **0/400**을 분리하고, 화면별 6개 키의 설정 페이지 판정을 바로잡았다.

0.52 [화면 계약 후보](workflow-screen-candidates-052.md)는 기존 미정리 흐름 159개 중 우선 18개에 대해 원본에서 확인할 일곱 관문을 작성했다. 새 화면 후보 14개와 이전 후보 연결 3개이며 아직 정식 45개 화면 계약이나 설치본 완료에 포함하지 않는다. 실제 팝업·취소·오류·결과·재시작은 Craft Anything CLI 원본 관찰과 Rocketbrain 설치본의 같은 조건 입력으로 판정한다.

0.52 요구사항 재감사는 IntelliJ·DataGrip의 첫 실행, 기존 소스·Maven/Gradle 가져오기, Enterprise Clone, DataGrip Clone 후 프로젝트 열기·Attach·매핑을 [원본 관찰과 소스/설치본으로 분리](import-parity-audit-052.md)했다. IntelliJ의 외부 모델 `Project from Existing Sources` 분기와 DataGrip의 이전 설정·기본 프로젝트 생성은 현재 기능 공백이다. Safe Mode의 신뢰 제한은 소스 경로가 있으나 설치본 결과는 아직 대조하지 않았다.

0.51 소스 후보는 IntelliJ의 Create Test를 기존 Maven 테스트 루트와 직접 선언된 JUnit 5 의존성이 있는 단일 Java 클래스에 한해 연결했다. Alt+Enter와 Ctrl+Shift+T에서 제한된 대화창을 열어 선택한 공개 메서드의 새 테스트 파일을 만든다. DataGrip의 Clone은 관찰된 Git/VCS·File 메뉴에서 시작하며, 복제 후 새 프로젝트 열기와 기존 프로젝트 유지, 이후 Files Attach와 명시적 Git 매핑을 구분한다. 두 경로 모두 원본과 설치본의 같은 조건 입력 검증은 남아 있다. [Create Test 범위](create-test-source-051.md) · [DataGrip Clone/Attach 범위](datagrip-clone-attach-051-source.md)

0.50 요구사항 감사에서 작업 흐름 181개와 선택 화면 계약 45개의 명시적 ID 연결을 전수 확인했다. 화면 계약 연결 20개, 흐름 단위의 직접 소스 근거만 있는 것 2개, 둘 다 미정리 159개다. 후자도 기능 미구현을 뜻하지 않는다. 프로젝트 없는 Home 파일 편집, 기존 모듈 Facet, 두 제품 Bookmarks 팝업의 화면 계약 3개는 공식 문서 기반 후보로 기록했으며 선택 화면 45개·315관문과 설치본 완료 0/315는 그대로다. [전수 연결표](workflow-screen-traceability-050.md) · [후보 일곱 관문](workflow-screen-proposals-050.json)

새 P0 화면 15개를 포함한 45개 전체의 소스 경로를 다시 판정했다. 0.56 Repair IDE 소스 추가 후 제한된 경로 13개, 주 화면·결과가 일부 빠진 경로 32개, 화면 경로 없음 0개, 미평가 0개다. Create Test는 제한된 대화창·파일 생성까지 연결됐지만 라이브러리 Fix와 다른 빌드·상속 조건이 남아 있다. DataGrip Clone/Attach와 DataGrip 전용 VCS 매핑도 원본의 전체 화면·결과를 아직 충족하지 않는다. 이는 설치본 동등성 판정이 아니며 같은 조건 완료는 0/315관문이다. [화면별 감사](p0-source-round9-050.md)

0.50 소스 후보에서 Oracle 중앙 데이터 소스의 제한된 조회 콘솔을 추가했다. 관찰된 일반 테이블의 단순 SELECT만 실행하고 결과를 읽기 전용 표에 표시한다. 모의 JDBC 작업자 시험은 통과했지만 실제 Oracle 서버·설치본·원본 DataGrip 비교는 없으므로 공급자 동일 조건 검증은 0/357관문이다. [범위와 시험](oracle-readonly-console-source-050.md) · [공급자별 소스 원장](datagrip-provider-source-matrix-050.md)

0.49 소스 후보는 Java Alt+Enter의 선택 항목 미리보기와 Ctrl+Q 표시 전환을 연결했다. Code OSS 고정 소스·번들 패치와 회귀 시험은 통과했지만 원본과 설치본의 팝업 위치·입력·결과는 아직 대조하지 않았다. 사용자 설치본의 Ctrl+클릭 실패는 원인을 확정하지 못해, 같은 프로필에서 활성 파일·프로젝트·정의 요청을 기록하도록 시험을 보강했다. [미리보기 범위](java-intention-preview-source-20261203.md) · [Ctrl+클릭 조사](java-ctrl-click-profile-forensics-20261203.md)

DataGrip 공식 목록의 DBMS 공급자 51계열(Complete 29, Basic 22)을 연결·탐색·SQL·그리드·메타데이터로 나눠 다시 셌다. 중앙의 제한된 경로는 6계열, 별도 흐름은 2계열, 공급자 전용 경로가 없는 계열은 43개다. DDL 데이터 소스, 클라우드 변형, 사용자 정의 JDBC 드라이버와 각각의 설정·인증 흐름은 이 51계열 분모 밖이며 별도 계약이 필요하다. 실제 설치본의 동일 조건 연결 검증은 0/357관문이다. [공급자별 근거](datagrip-provider-source-matrix-049.md)

0.49 소스 후보에서 Enterprise Clone 뒤 Safe Mode 또는 Java 모델이 없는 폴더의 열기를 취소했을 때도 성공으로 표시되던 경로를 수정했다. 모의 명령 시험은 통과했으며 0.49 설치본의 Enterprise 가져오기와 원본 IntelliJ의 같은 조건 검증은 남아 있다. [소스 검수](idea-enterprise-open-cancel-source-049.md)

0.48 소스 후보는 Java 정의 요청의 대기를 클릭 시점부터 계산하고, 반복 Ctrl+Space의 추가 후보를 편집기 제안 목록에 표시하며, Settings > Appearance에서 메인 메뉴 배치 3종을 적용·저장한다. Java 시작·완성의 합성 시험과 실제 JDT 후보 계산 시험, 메인 메뉴의 합성 화면 시험은 통과했다. 사용자의 모든 Ctrl+클릭 실패, 실제 팝업 입력과 메뉴 위치는 원본·설치본의 같은 조건 검수 전까지 해결로 판정하지 않는다. [정의 대기](java-definition-wait-window-source-048.md) · [완성 팝업](java-inline-completion-source-048.md) · [메뉴 배치](idea-main-menu-placement-048-source.md) · [설치본 검사 순서](desktop-048-paired-qa-plan-20261203.md)

후속 소스 후보에서 Enterprise Clone의 서버·공급자 전환 중 늦게 온 로그인·저장소 목록 응답을 현재 화면에 적용하지 않도록 수정했다. 이전 서버 토큰·저장소 선택도 전환 시 지운다. 합성 화면 시험과 빌드를 통과했지만 실제 Enterprise 가져오기와 원본·설치본 비교는 남아 있다. [소스 범위](idea-enterprise-account-switch-source-048.md)

공식 2026.3 도움말과 기존 작업 흐름을 대조해 테스트 생성, Diff, IDE 복구, Services, 업데이트, VCS 매핑, 최근 프로젝트, 외부 파일 충돌의 화면 계약 8개를 더했다. 선택된 P0 화면은 45개·315관문이며 P0 작업 흐름 19개 각각에 화면 계약이 연결됐다. 원본·Rocketbrain 설치본의 같은 조건 완료는 0/315관문이다. [앞선 화면 계약](p0-screen-contracts-round7-20261203.md) · [새 화면 계약](p0-screen-contracts-round8-20261203.md)

0.47 소스 후보에 Java 모드의 Code·Refactor·Build·Tools와 DataGrip 모드의 Code·Refactor·Tools 상단 메뉴를 추가했다. 기존 명령에 연결한 메뉴와 모드 전환은 소스 시험으로 확인했다. 전체 항목·배치·팝업의 원본 및 설치본 대조는 남아 있다. [상단 메뉴 범위](jetbrains-top-menus-047-source.md)

0.47 소스 후보에서는 Settings의 Main Menu 편집과 Microsoft SQL Server의 제한된 저장 프로필→탐색기→읽기 전용 테이블·콘솔 결과 경로를 연결했다. 메뉴 등록·SQL Server 모의 어댑터의 통합 검사가 통과했다. 실제 SQL Server 접속, 원본·설치본의 같은 입력과 화면 비교는 남아 있다. [메뉴 범위](settings-main-menu-groups-047-source.md) · [SQL Server 범위](sqlserver-catalog-source-047-20261203.md)

0.47 SQLite 소스 후보는 중앙 테이블 탭에서 지원되는 한 셀을 선택해 검토·확정하고 같은 탭을 재조회한다. 소유 임시 SQLite 파일의 실제 커밋·외부 변경 충돌 거부, 브라우저 그리드 입력 시험이 통과했다. 뷰와 복잡한 테이블은 읽기 전용이며 원본 DataGrip·Rocketbrain 설치본의 직접 비교는 남아 있다. [셀 편집 범위](sqlite-central-cell-edit-source-047.md)

현재 공개 개발 채널 릴리스는 Desktop 0.42.0·확장 0.196.0이다. 0.45.0·0.198.0은 [앞선 설치 후보](desktop-0450-package-candidate-20261203.md)이며, 0.46.0·0.199.0은 [새 소스 설치 후보](desktop-0460-package-candidate-20261203.md)다. IntelliJ IDEA 120개와 DataGrip 96개, 총 216개 기존 항목을 유지한다. 원본 제품과 설치본의 같은 조건 검증은 아직 0건이다.

0.46 소스 후보에서는 Java Ctrl+클릭의 빈 정의 결과가 화면에서 침묵하지 않도록 Code OSS 코어 표시 조건을 좁혀 수정했다. Ctrl+B/Shift+B/Alt+B/U의 소스 경로와 실제 JDT 오버로드·상위 메서드 결과를 다시 확인했다. 설치본과 원본 IntelliJ의 같은 입력 비교는 아직 없다. [탐색 입력 감사](java-navigation-046-source-audit.md)

0.47 Java 소스 후보는 작업공간 모드를 Java 공급자 등록 직후에 켜고 이후 도구 하나가 초기화에 실패해도 Java 탐색을 남기는 경로를 마련했다. 실패 주입·Java 시작 검사는 통과했지만 사용자가 신고한 전역 Ctrl+클릭 실패의 실제 원인은 설치본 입력 전까지 미확인이다. [활성화 경로 감사](java-activation-mode-isolation-047-source.md)

0.47 소스 후보는 Settings의 Main Menu 편집을 현재 등록된 최상위·하위 메뉴로 확장했다. 메뉴 간 명령 추가·삭제·이동·복원, 모드 변경 뒤 설정 유지와 실제 메뉴 명령 실행을 소스 시험으로 확인했다. [범위와 남은 검수](settings-main-menu-groups-047-source.md)

0.46 통합 소스에는 GitHub Enterprise 계정의 서버 저장소 검색, Main Toolbar 편집, PostgreSQL·SQLite 탐색기 객체의 중앙 읽기 전용 데이터 탭, Java Debug Watch 자동 평가·재실행 보존을 연결했다. 소유 PostgreSQL 서버에서 중앙 Test·Apply→탐색기·콘솔·결과 두 행과 승인된 셀 편집을 확인했다. 소유 SQLite 파일에서는 테이블·뷰 조회, 500행 경계, 파일 불변과 오래된 스냅샷 거절을 확인했다. MySQL·MariaDB 중앙 대화상자의 후속 실서버 재시험도 3/3 통과했다. 각 변경의 상세 범위와 남은 화면 관문은 [Enterprise 검색](idea-enterprise-server-search-046-source.md), [Toolbar 설정](settings-menus-toolbar-046-source.md), [PostgreSQL 결과](postgresql-explorer-result-source-046.md), [PostgreSQL 중앙 탭](postgresql-central-object-tab-source-047.md), [SQLite 중앙 탭](sqlite-central-table-source-047.md), [Debug 창](idea-debug-window-source-2026-12-03.md)에 기록했다. 이 실서버·소스 검사는 원본과 Rocketbrain 설치본의 UI 동등성을 입증하지 않는다.

기존 비공개 대형 시험 저장소에서는 비대화형 Git 자격으로 원격을 읽었고, 같은 자격으로 0.46 계정 API 로그인과 정확·이름 검색이 성공했다. 기존 체크아웃의 Gradle 모델 후보도 확인했다. 실제 UI의 Clone→Open→Java 탐색 연속 실행과 사용자의 가져오기 실패 원인은 여전히 미확인이다. [실제 서비스 headless 검사](enterprise-headless-live-046.md)

0.34.0 첫·세 번째 격리 후보에서는 Settings·DB 콘솔·Java 저장소의 시작 오류를 발견해 수정했다. 네 번째 후보는 설치·해시와 시작 로그 오류 0건을 확인했다. 화면 잠금 때문에 원본 제품과 설치본의 버튼·키 입력 대조는 아직 0건이며 GitHub Releases에는 게시하지 않았다. [0.32.0 검사](desktop-0320-package-verification-20261202.md) · [0.33.0 검사](desktop-0330-package-verification-20261202.md) · [0.34.0 검사](desktop-0340-package-verification-20261203.md)

0.35.0도 별도 설치·내장 확장 해시·시작 로그 범위에서 확인했다. 전체 오프라인 회귀는 3,036건 중 2,728건 통과·실패 0건이며, 임시 MySQL·MariaDB의 설계 DDL 백엔드 테스트도 각각 통과했다. 잠금 상태라 새 메뉴·팝업·키 입력의 설치본 직접 조작과 원본 대조는 아직 없다. [0.35.0 검사](desktop-0350-package-verification-20261203.md)

0.36.0 소스에서는 프로젝트 신뢰 창, Java 실행 구성·테스트 결과, Project 미리보기와 검색 범위, DataGrip 탐색기 다중 스키마·다이어그램 메뉴, 그리드 제출 흐름을 보강했다. 원본 IntelliJ 신뢰 창은 Craft CLI 캡처와 대상 창에 한정한 키 입력으로 취소·기본 신뢰·안전 모드를 각각 관찰했다. 이후 원본 DataGrip의 PostgreSQL 설정 창과 전체 공급자 메뉴도 직접 열었다. 현재 화면별 소스 판정은 [원장](p0-source-gap-audit-20261202.json)에 있다. [IntelliJ 입력 관찰](idea-trust-cli-input-observation-20261203.md) · [DataGrip 창 관찰](datagrip-postgresql-data-source-dialog-observation-20261203.md)

0.63.0 당시 DB 공급자 51종의 선택 목록과 실제 지원 범위는 다르다. 중앙 연결 경로는 MySQL·MariaDB·PostgreSQL·SQLite·Microsoft SQL Server·Oracle·H2·DuckDB 8종에 제한적으로 있고, MongoDB 1종은 별도 연결 경로만 있다. 나머지 42종은 공급자별 연결 경로가 없다. DuckDB는 중앙 Test·Apply, 저장 프로필의 스키마→테이블·뷰→열 탐색, 한 번에 최대 500행의 읽기 전용 쿼리와 공용 결과 탭을 소스에 연결했다. 한 번에 활성 세션은 하나이고 셀 편집·쓰기는 지원하지 않는다. 원본 DataGrip과 설치본의 같은 조건 대조는 아직 없다. [0.63 공급자 원장](datagrip-provider-source-matrix-063.json) · [DuckDB 범위](datagrip-duckdb-central-explorer-063-source.md) · [DBMS 단계별 소스 판정](dbms-stage-support-source-20261203.md) · [SQL Server 소스 범위](sqlserver-catalog-source-047-20261203.md) · [Oracle 제한 조회 범위](oracle-readonly-console-source-050.md) · [Java 편집기 팝업 누락 판정](java-editor-popup-gap-20261203.md)

0.36.0은 격리 설치, 내장 확장 해시, 설치본 호스트 시험 6건과 합성 Maven 메서드의 실제 Ctrl+호버·클릭·선언 탭 이동을 확인했다. 전체 오프라인 회귀는 3,069건 중 2,761건 통과·실패 0건이다. 이 입력은 사용자 프로젝트 전체와 원본 IntelliJ의 동일 조건 대조가 아니다. [0.36.0 설치 검사](desktop-0360-package-verification-20261203.md)

같은 설치본에서 프로젝트 신뢰 창의 열지 않기·안전 모드·프로젝트 신뢰를 각각 눌렀다. 프로젝트 신뢰 뒤 Windows 기본 Java 가져오기 검토창과 취소 결과까지 확인했다. Continue 이후 가져오기 완료와 원본 IntelliJ에서 같은 입력의 결과는 아직 대조하지 않았다.

0.36.0과 첫 0.37.0 설치본의 Home Clone 창 렌더러 오류를 수정했다. 최종 0.37.0 설치본에서는 일회용 로컬 Git 복제에서 프로젝트 열기까지 통과했으며 새 프로필의 Java 엔진은 설정이 필요했다. PostgreSQL 중앙 데이터 소스 창의 다섯 탭·취소를 설치본에서 눌렀고, 실제 MySQL·MariaDB 서버의 Test·Apply·재시험은 통과했다. Java Ctrl+Shift+I는 설치본에서 Code OSS 인라인 Peek를 열지만 원본의 떠 있는 팝업 배치와 다르다. 대형 Enterprise 프로젝트에서는 JDK 메서드와 프로젝트 내부 일반 메서드 한 곳씩 Ctrl+클릭 이동이 통과했고, 초기 실패는 시험 좌표 오류였다. [0.37.0 설치 검사](desktop-0370-package-verification-20261203.md) · [대형 프로젝트 탐색](java-large-project-navigation-verification-20261203.md) · [DataGrip 배치 차이](datagrip-postgresql-dialog-visual-gap-20261203.md)

0.38.0 격리 설치본에서는 빈 Database Explorer의 PostgreSQL 빠른 행과 전체 공급자 메뉴를 트리 키 입력으로 열었다. 중앙 설정창의 왼쪽 목록·Problems, 오른쪽 입력과 하단 버튼의 위치를 원본 DataGrip 화면에 더 가깝게 바꾸고 `URL only` 입력·파생값·취소를 눌러 확인했다. PostgreSQL 실서버 연결과 원본의 동일 입력 비교는 아직 없다. 전체 오프라인 회귀 3,085건 중 2,777건 통과·실패 0건, MySQL·MariaDB 중앙 세션 서버 검사 3/3, 설치본 확장 호스트 6/6이다. 대형 Enterprise Java 표본의 내부 호출 4개·JDK 호출 1개 이동은 통과했으나 미분류 후보와 진단 시간 초과 때문에 전체 배치 시험은 실패했다. [0.38.0 격리 설치 검사](desktop-0380-package-verification-20261203.md)

0.39.0 최종2 격리 설치본에서는 Home Clone의 Repository URL 경로로 권한 있는 Enterprise 저장소를 얕게 복제해 기존 시험 사본과 HEAD, 추적 파일 5,771개를 대조했다. 복제 뒤 Java 프로젝트 가져오기는 이 시험에서 진행하지 않았다. 원본 DataGrip의 Complete 메뉴 31개 순서에 맞춘 설치본 메뉴와 `Other` 열기·닫기, PostgreSQL `URL only`·Cancel을 직접 눌렀다. `Other` 내부·공급자별 설정 결과와 원본 IntelliJ Clone 입력 결과는 아직 미관찰이다. 오프라인 3,094건 중 2,786건 통과·실패 0건, MySQL·MariaDB 실서버 3/3, 설치본 확장 호스트 6/6이다. [0.39.0 설치 검사](desktop-0390-package-verification-20261203.md)

0.40.0 최종 격리 설치본에서는 같은 비공개 Enterprise 저장소의 Clone → Open/Trust → Java 가져오기 Continue 뒤 JDT 프로젝트 16개·소스 루트 44개를 확인했다. 별도 Maven 표본에서 Ctrl+클릭 선언 이동과 뒤로 가기를 직접 눌렀다. 원본 DataGrip에서 관찰한 Complete 31행·Other 23행을 설치본 메뉴와 대조했고, MySQL·MariaDB 기본 General 창의 Cancel 및 소유 실서버의 Test·Apply·재시험을 확인했다. 원본 IntelliJ의 동일 Clone/Java 결과와 원본 DataGrip의 Test/Apply 결과는 아직 대조하지 않았다. 오프라인 3,106건 중 2,798건 통과·308건 건너뜀·실패 0건, 설치본 호스트 6/6이다. [0.40.0 설치 검사](desktop-0400-package-verification-20261203.md)

0.41.0 최종3 격리 설치본에서는 Settings의 `Ctrl+Alt+S`·지원 설정 Apply/Cancel·재시작, Java 테스트 `Ctrl+Shift+F10`, MySQL·MariaDB의 강제 새로고침·DDL 복사/콘솔 삽입·데이터 소스 복제 키를 실제 입력으로 확인했다. 비공개 대형 Java 프로젝트에서는 실제 메서드 토큰의 Ctrl+클릭→정의→뒤로 가기 세 범주가 통과했고, Java Projects가 메타데이터 재시도 뒤 프로젝트 16개·소스 루트 44개로 자동 채워졌다. MySQL 테이블 단일 클릭은 선택만 하고 더블클릭·F4가 열지만, 여전히 SQL 편집기와 하단 결과를 열어 DataGrip 문서의 중앙 데이터 편집기와 다르다. 원본 IDEA의 Main menu Apply/Cancel/재시작과 Project View Mode 다섯 메뉴도 별도 격리 관찰로 기록했다. [0.41.0 설치 검사](desktop-0410-package-verification-20261203.md) · [원본 View/Settings](idea-view-settings-cli-followup-20261203.md)

0.42.0 최종4 격리 설치본에서는 원본 IntelliJ에서 직접 본 Project View Mode 다섯 행을 같은 위치에서 선택했고, 별도 Window의 Alt+F4·복원·재시작 뒤 활성 pom.xml 탭 보존을 확인했다. DataGrip 테이블은 더블클릭·F4로 중앙 편집기 탭을 열며, 소유 MySQL·MariaDB에서 초안 복원과 행 커밋, SQL 하단 결과를 확인했다. MySQL 미리보기 실패 뒤에는 오류 탭을 유지하고 Retry Table Load로 같은 탭을 복원했다. 앞선 0.42 후보의 비공개 대형 Java 프로젝트에서는 실제 메서드 세 호출의 Ctrl+클릭 선언 이동·뒤로 가기를 확인했다. Java Setup 자동 열기는 작업공간별 첫 시작 한 번으로 제한했고 최종4 설치본 재시작에서 활성 POM 탭을 확인했다. 원본 DataGrip과 Rocketbrain은 같은 소유 MySQL 서버의 행을 각각 바꾸는 데 성공했지만 편집 입력·툴바·Files 배치가 다르다. 기존 0.41.0 설치본의 앱 내부 0.42.0 업데이트 검사는 Windows 잠금 상태라 아직 진행하지 못했다. [0.42.0 설치·릴리스 검사](desktop-0420-package-verification-20261203.md) · [동일 서버 비교](datagrip-central-table-live-pair-20261203.md)

원본 DataGrip 2026.3의 격리 프로젝트와 소유 MySQL 8.4 서버에서 DB 탐색기 키 네 개를 실제로 눌렀다. `Ctrl+Shift+F5` 뒤 외부에서 추가한 테이블이 탐색기에 나타났고, `Ctrl+Alt+Shift+G`는 선택 테이블·소스의 DDL을 각각 복사했다. `Ctrl+Alt+Shift+B`는 테이블에서 새 DDL 콘솔을 열었으나 소스 선택에서는 화면 변화가 확인되지 않았다. `Ctrl+D`는 소스 복제 초안을 열었고 Cancel은 초안을 버렸으며 Apply 후 바꾼 이름이 남았다. 이는 **원본 설치본 관찰**이다. Rocketbrain 설치본의 같은 네 입력과 결과가 일치한다는 판정은 아니다. [원본 입력·화면 기록](datagrip-db-keys-cli-observation-20261203.md)

원본 DataGrip에서 테이블 한 번 클릭은 행 선택만 했다. Rocketbrain 0.41.0 최종 격리 설치본도 소유 MySQL에서 단일 클릭·더블클릭·F4의 선택·열기 구분을 통과했다. 중앙 데이터 편집기 탭 배치는 아직 달라 DG-095는 부분 구현으로 유지한다. [직접 입력·화면 근거](datagrip-table-selection-round-20261203.md)

**216개는 원본 제품의 전체 기능 목록이 아니라 이전에 선정한 주요 작업 주제다.** 현재 원본 화면·팝업·결과의 전수 관찰과 독립 앱의 같은 흐름 검증을 다시 진행한다. 과거 `implemented` 및 키맵 `linked` 표시를 전체 완성률로 해석하지 않는다. [전수조사 현황](reference-audit-status-20261202.md) · [목표와 완료 조건](parity-goal-plan-20261202.md) · [216행 정적 근거 원장](functional-parity-ledger-20261202.md) · [IDEA 120행 원본 관찰](idea-functional-inventory-20261202.md) · [DataGrip 96행 원본 관찰](datagrip-functional-inventory-20261202.md)

아래 합계는 이전 확장과 제한된 범위 검증의 기록이다. 현재 독립 앱에서 쓸 수 있는 기능과 원본 제품의 동등성 판정은 [Desktop 기능 재점검](functional-parity-audit-20261201.md)에서 별도로 확인한다. 지원 범위와 공개 소스 경로는 [전체 판정 데이터](feature-status.json)에 있다.

미변경 행의 수치와 인용된 최종 VSIX 표현은 이전 검증 이력을 보존한다. [확장 검증](verification.json)과 [Desktop 0.24.0 Windows 실행 검증](desktop-keymap-0240-verification.json)에 릴리스별 집계와 실행 근거가 있다.

0.26.0 설치본에서는 Project 도구창의 우클릭 이동·숨김과 재시작 보존, Java 첫 실행의 엔진 설치·자동 시작, MySQL·MariaDB의 콘솔별 출력과 큰 파일 가져오기 버튼 진입을 확인했다. [설치본 판정](product-parity-baseline.md)과 [기능별 재점검](functional-parity-audit-20261201.md)에 이 범위와 남은 작업을 적었다.

IntelliJ 프로젝트 가져오기는 기존 기능표에 독립 흐름으로 기록되지 않았다. 원본의 Home Open·New·Clone 배치, 복수 모델 후보 화면, 단일 Maven 프로젝트 신뢰 창과 이미 열린 Project 창을 제한적으로 관찰했다. 신뢰 창의 취소·기본 신뢰·Safe Mode 키 입력은 확인했으나 Home 버튼 클릭은 입력 도구가 동작시키지 못했고, JDK·동기화·완료 화면도 미관찰이다. [프로젝트 가져오기 재점검](idea-project-import-audit-20261201.md) · [Home Craft CLI 관찰](idea-home-entry-cli-observation-20261203.md)

Clone 중앙 창과 실제 Git 복제, 창 전환 뒤 Java Import 재개를 새 소스에 연결했다. 최종 0.37.0 설치본에서는 **로컬 원격 복제부터 폴더 열기까지** 직접 눌러 확인했다. Enterprise 인증·원본 동등성은 판정하지 않았다. Enterprise 직접 URL에서 입력 토큰이 사용되지 않는 등 소스에서 확인한 끊김은 [별도 감사](idea-enterprise-clone-gap-20261203.md)에 기록했다. [구현·테스트 범위와 남은 확인](clone-import-source-round-20261202.md) · [설치본 결과](idea-clone-installed-entry-audit-20261203.md)

Java Home·프로젝트 위젯·File의 `Open`은 빌드 파일과 폴더를 선택해 모델 검토 또는 일반 폴더 열기로 이어진다. 소스 테스트를 통과했으며 설치본 클릭은 미검증이다. [열기 경로](java-open-project-source-round-20261202.md)

Java·Kotlin·빈 프로젝트의 중앙 New Project 마법사를 Home·File·Project 메뉴에 연결했다. 생성과 취소, 신뢰·창 선택까지 소스 테스트를 통과했으나 새 설치본 클릭은 미검증이다. [구현 범위와 남은 동선](new-project-source-round-20261202.md)

DataGrip Data Sources and Drivers의 초안·Test·Apply·OK·Cancel 상태 모델은 MySQL·MariaDB 실서버의 한정된 시험을 통과했다. 당시 중앙 창 어댑터는 두 종이었고 0.37.0에서 제한적 PostgreSQL 경로를 추가했다. [백엔드와 공급자 범위](data-source-dialog-model-round-20261202.md)

Data Sources and Drivers 중앙 창을 Home·File·탐색기 진입점에 연결했다. 0.37.0 설치본의 Home에서 PostgreSQL 선택·탭·Cancel을 확인했다. 다른 진입점과 원본의 동일 입력은 남아 있다. [창 소스와 남은 기능](data-source-dialog-ui-round-20261202.md) · [설치본 결과](postgresql-central-data-source-source-20261203.md)

IntelliJ Run/Debug Configurations의 중앙 화면과 영구 Application 구성 편집·실행을 연결했다. `Alt+Shift+F10`의 선택 팝업과 `0`, 중앙 화면의 `Alt+Insert`도 소스 검사를 통과했다. 새 설치본 입력과 원본 동등성은 미검증이다. [모델 범위](run-config-dialog-model-round-20261202.md) · [중앙 화면 범위](run-config-dialog-ui-round-20261202.md)

0.39.0 소스에서 Enterprise 탭은 로그인한 계정의 저장소 선택으로 연결하고, 계정 목록에 없는 HTTPS/SSH 주소는 별도 Repository URL 탭에서 Git 자격 증명으로 복제하도록 분리했다. Enterprise 저장소의 Repository URL 얕은 복제는 최종2 설치본에서 통과했지만 계정 탭 로그인, Java 가져오기 완료와 원본의 동일 입력은 미검증이다. [이전 직접 URL 범위](enterprise-import-direct-url-round-20261202.md) · [끊김 감사](idea-enterprise-clone-gap-20261203.md)

Database Output 헤더에 Output·Result·Query Plan과 session client 메뉴를 연결했다. 계획의 원문·연산자·복사와 세션 관리 진입은 DOM 검사로 확인했다. 설치본 SQL 실행과 원본 화면 대조는 남았다. [이번 화면 범위](database-output-ui-round-20261202.md)

이번 소스에서는 Run/Debug Configurations의 Application·Spring Boot 템플릿 선택과 Java main CodeLens 임시 구성 저장, Search Everywhere Text의 대소문자·전체 단어·정규식 옵션, DataGrip 탐색기의 New Column·Index·Primary Key·Foreign Key, Services에서 선택한 클라이언트의 Database Output 표시를 추가했다. 소스·DOM 집중 검사는 통과했으며 원본·설치본의 같은 입력 대조는 아직 없다. [실행 구성](idea-run-config-source-round-2026-12-03.md) · [검색](idea-search-everywhere-2026-12-03.md) · [탐색기](datagrip-explorer-node-actions-20261203.md) · [출력](datagrip-output-client-selection-source-20261203.md)

이어서 Project의 `Space` 미리보기, JUnit·TestNG·Maven·Gradle 실행 구성, Search Everywhere의 절대 경로·결과 제한 전 필터, 테스트 결과의 선택 Debug·실패 값 비교·실행 이력, Database Explorer의 다중 스키마, 그리드의 Submit·Preview·Auto/Manual·Commit·Roll Back, 다이어그램의 선택 테이블 범위·임시 미리보기·저장 좌표 재열기를 소스에 연결했다. MySQL·MariaDB의 그리드 트랜잭션은 일회용 실서버에서 외부 조회로 확인했다. **이 추가 범위의 원본·Rocketbrain 설치본 같은 입력 대조는 0건이다.** [Project](idea-project-preview-popup-source-20261203.md) · [실행 구성](idea-run-configuration-templates-source-20261203.md) · [검색](idea-search-everywhere-scope-source-20261203.md) · [테스트 결과](idea-test-run-results-source-2026-12-03.md) · [탐색기](datagrip-explorer-multi-schema-source-20261203.md) · [그리드](datagrip-grid-submit-source-20261203.md) · [다이어그램](datagrip-diagram-explorer-flow-20261203.md)

Java 시작 실패 뒤 정의 요청 재시도를 고쳤고 디버거 팩터리의 manifest 선언을 회귀 검사에 넣었다. 12월 1일 한 사용자 세션의 확장 활성화 실패 로그는 확인했으나 현재 신고와 같은 세션인지는 미확인이다. [로그·소스 판정](java-navigation-activation-audit-20261202.md)

IntelliJ·DataGrip의 선택된 우선 화면 45개를 각각 일곱 검증 관문으로 세분화했다. 프로젝트 가져오기·새 프로젝트·신뢰·Enterprise Clone·중앙 데이터 소스 설정창과 첫 실행·DataGrip 프로젝트·복제·Run Anything·찾기/바꾸기, 테스트 생성·비교·복구·Services·업데이트·VCS 매핑·최근 프로젝트·파일 충돌을 별도 화면 계약으로 추가했다. 현재 동일 흐름의 원본·설치본 대조를 끝낸 관문은 없다. [화면·DB 공급자 감사](p0-screen-contracts-provider-audit-20261202.md) · [2차](p0-screen-contracts-round2-20261202.md) · [3차](p0-screen-contracts-round3-20261202.md) · [4차](p0-screen-contracts-round4-20261202.md) · [5차](p0-screen-contracts-round5-20261202.md) · [6차](p0-screen-contracts-round6-20261203.md) · [7차](p0-screen-contracts-round7-20261203.md) · [8차](p0-screen-contracts-round8-20261203.md)

기존 216개 기능 주제, 독립 워크플로 181개, 선택된 P0 화면 45개, 합계 442개 이종 원장 항목과 DB 공급자 51종의 적용 단계를 [요구사항 전수 원장](requirements-coverage-ledger-20261202.md)에 분리했다. 기존 주제 216개와 보충 흐름 15개, 합계 231개에 공식 문서 기반 상세 7관문 계약을 작성했다. 가져오기 통합 항목은 다섯 작업 흐름으로 나누고 대체 이력에 보존했다. 공급자별 연결 계약 51개와 수용 관문 357칸을 별도 등록했으나 공급자별 필드·오류·보존까지 완전히 문서화한 계약은 0개이며 적용성 66칸도 미확정이다. 현재 설치본에서 원본과 같은 조건으로 관찰한 관문은 0개다.

원본 DataGrip의 All Data Sources 메뉴에서는 Complete Support **31행**, `Other`의 Basic Support **23행**과 순서를 직접 관찰했다. 공식 DB 계열은 Complete 29종·Basic 22종이며, 메뉴에서 추가로 보인 `InfluxDB`는 연결 지원이 미확정이다. Amazon Aurora MySQL·Azure Synapse Analytics는 별도 진입 변형이고 `Couchbase Server`의 공식 계열 연결도 미확정이다. Rocketbrain 소스 메뉴는 31+23행을 이 순서로 표시하나 새 설치본에서의 동일 조건 입력 대조는 남았다. [메뉴 관찰·계열 매핑](datagrip-provider-menu-overlay-20261203.json) · [원본 Other 화면](datagrip-other-submenu-cli-observation-20261203.md)

MariaDB·MySQL·PostgreSQL·Microsoft SQL Server·LocalDB·Oracle·SQLite의 연결 유형과 인증·드라이버 분기를 공식 2026.3 문서에서 읽어 [공급자 계약](datagrip-provider-connection-contracts-20261203.json)에 추가했다. 우선 7종의 연결 유형 19개에 분기별 검수 항목 5개씩을 기록했다. 이 목록은 구현·원본 화면 관찰·설치본 성공 판정이 아니다. 공급자별 완전 지정 계약 0/51, 같은 조건으로 원본과 설치본을 비교한 관문 0/357을 유지한다. [우선 7종 조사](datagrip-p0-connection-branches-20261203.md) · [분기별 수용 항목](datagrip-p0-connection-acceptance-cases-20261203.md)

51종 공급자를 공식 문서 근거로 모두 분류했다. 29종은 공급자별 연결 유형 83개와 유형별 검수 질문을 기록했고, 나머지 Basic Support 22종은 문서에 공급자별 입력·인증이 없어 공통 JDBC 절차와 공급자별 질문 110개를 기록했다. 이 분류는 상세 계약 완성 또는 기능 구현이 아니다. [공급자별 분기](datagrip-p1-connection-branches-20261203.md) · [Basic 공통 절차](datagrip-basic-provider-connection-procedures-20261203.md)

원본 DataGrip의 MySQL·MariaDB 기본 연결창에서는 양쪽 모두 연결 유형 3개와 인증·Save·URL·하단 버튼을 직접 확인했다. MariaDB에는 드라이버 Download와 Problems 1이 표시됐고 MySQL에는 없었다. 각 선택지의 결과, Cancel, 실제 연결은 아직 관찰하지 않았다. [원본 기본 창](datagrip-mysql-mariadb-default-dialog-cli-observation-20261203.md)

설정 화면의 세부 컨트롤은 기능 행과 분리했다. 공식 IntelliJ 우선 설정 4페이지에서 226행, DataGrip UI Reference 141페이지에서 1,462행을 해시 검증 원장에 기록했다. 처음 미연결 DataGrip 61페이지·696행을 전수 분류해 103행을 기존 ID에 페이지 맥락으로 연결했고, 전체 1,688행 중 1,095행 연결·593행 미연결이다. 별도 화면·동작 후보 14개와 혼합 설정의 영역별 후보 37개를 구분했다. 혼합 설정 145행은 일반 89·기능 조건부 55·macOS 전용 1로 행별 판정을 기록했다. 적용 범위 판정 표시 470행은 모든 행의 적용 조건을 확정했다는 뜻이 아니다. 행별 수락 계약과 설치본 동등성 검증은 각각 0건이다. [IntelliJ 설정 감사](idea-ui-settings-source-gap-20261203.md) · [DataGrip UI 감사](datagrip-ui-reference-source-gap-20261203.md) · [요구사항 연결](ui-control-requirement-links-20261203.md)

잠금 해제된 원본 IntelliJ에서 Craft CLI로 상단 톱니의 `Settings…`를 눌러 Appearance, Keymap, Editor > General > Appearance 세 페이지와 변경 없는 Cancel을 직접 확인했다. 후속 격리 프로필에서는 `Ctrl+Alt+S`로 Settings가 열렸고 Main menu 선택의 Cancel·Apply·재시작 보존, Project 옵션의 View Mode 다섯 항목을 확인했다. Editor Tabs와 다른 도구창 모드의 전환 결과는 아직 보지 않았다. 이 관찰을 0.41 설치본의 전체 동등성으로 계산하지 않는다. [첫 원본 설정 관찰](idea-settings-cli-observation-20261203.md) · [후속 View/Settings 관찰](idea-view-settings-cli-followup-20261203.md)

Windows 기본 키맵의 과거 400개는 공식 요약 범위이며 전체 키 수가 아니다. 요약 밖 공식 후보 34개 중 대상 입력 경로 15개를 제한된 소스 문맥에서 확인했고 19개는 조사한 경로에서 찾지 못했다. 이번 0.50 소스에는 Java 편집기의 타입 계층 `Ctrl+H`와 호출 계층 `Ctrl+Alt+H`를 기존 명령에 연결했다. 이전 감사에서 빠졌던 다섯 경로는 이미 소스에 있었으므로 새 구현으로 세지 않는다. 현재 설치본에서 400개 전체를 같은 화면·결과로 다시 검증한 수는 0개다. [키맵 잔여 감사](keymap-context-gap-20261203.md)

P0 화면 45개의 현재 **소스 경로**는 제한된 범위의 진입·표시·결과가 있는 것 13개, 주 화면 또는 결과가 빠진 것 32개, 해당 화면이 없는 것 0개로 판정했다. 미평가 화면은 없다. 이는 설치본 동등성 수치가 아니다. 기존 소스에는 Project 미리보기, Search Everywhere, Settings/Plugins, Java Debug·Test Results·Git Log·Commit·Maven·Gradle, DataGrip Services·탐색기·쿼리 콘솔 파일·Query Plan 화면을 연결했다. [화면별 소스 감사](p0-source-gap-audit-20261202.json) · [가져오기→탐색 연속 검수표](idea-import-navigation-journey-audit-20261203.md)

DataGrip 테이블 결과의 WHERE·ORDER BY 바, 조건 이력, 로컬·서버 정렬 전환과 서버 재조회의 Database Output 기록을 소스로 연결했다. 바는 제한된 조건 문법만 받으며 원본 팝업·임의 SQL 조건과의 동등성은 미검증이다. [범위와 검사](datagrip-where-order-toolbar-source-20261203.md)

두 제품의 설치본 초기 화면을 다시 관찰하고 216개 항목을 사용자 흐름에 매핑했다. 독립 흐름이 빠졌거나 과도하게 묶인 7개 요구사항도 보충했다. [1.0 요구사항 기준](reference-product-requirements-20261201.md)에 직접 본 화면과 공식 문서에서만 확인한 동작을 구분했다. [행별 등록부](reference-requirements-20261201.json)에는 기존 범위와 이번 관찰·동등성 미판정 상태를 남겼다.

현재 소스에서는 Java Home·프로젝트 가져오기·소스 루트 검토, 첫 실행의 검토 후 VS Code 편집기 설정 일부 가져오기, Edit/View 메뉴의 찾기·북마크·화면 설정, DataGrip 프로젝트·Files, SQL 파일 실행·SQL Generator·파일을 표로 열기·전체 행 검색을 연결했다. **0.28.0 격리 설치본에서는 Spring Maven·Gradle 프로젝트 가져오기와 MySQL 8.4.13·MariaDB 11.4.8의 연결→SQL→그리드 편집·커밋→외부 조회를 직접 확인했다.** DataGrip 기본 오른쪽의 별도 OUTLINE 탭을 제거하고 기본 결과 패널의 첫 행 가시성을 고쳤다. 원본 제품의 전체 화면·팝업·기능 동등성 판정은 없다. [이번 구현 범위](reference-implementation-20261201.md) · [0.28.0 설치본 검증](desktop-0280-installed-verification-20261202.md)

IDEA-015의 Ctrl+클릭 실패를 0.28.1에서 다시 조사했다. 설치된 IntelliJ IDEA 2026.3의 링크·선언 미리보기·새 탭 이동·뒤로 가기를 [직접 관찰](idea-ctrl-click-observation-20261202.md)했다. Rocketbrain에서는 Gradle 8.4를 Java 25로 가져오던 호환성 문제와 시작 중 첫 클릭이 인덱싱 전에 소멸하는 문제를 수정했다. **0.28.1 격리 설치본의 17모듈 Gradle 프로젝트에서 시작 중 한 번 누른 Ctrl+클릭이 추가 입력 없이 82.2초 후 선언으로 이동했다.** 준비 후 링크·소스 선언 팝업·모듈 간 이동·뒤로 가기·JDK 정의 열기와 Database 모드로 연 Spring Maven 프로젝트의 Java 선언 이동도 확인했다. [실제 설치본 검증과 남은 범위](java-ctrl-click-0281-installed-verification-20261202.md)

사용자의 실제 Rocketbrain 환경에서는 **모든 Java 메서드 Ctrl+클릭이 반응하지 않는다**는 보고가 남아 있다. 위 격리 표본의 성공으로 이 문제를 해결 판정하지 않는다. 같은 환경에서 실패 상태, 엔진·프로젝트 준비 상태, 포커스와 입력 경로를 재현해 원인을 확인해야 한다.

Desktop 0.34.0 첫 격리 후보의 확장 활성화에서는 DB 콘솔 저장소 오류가 Java 정의 공급자 등록 전에 발생했다. 수정 후보의 새 시작 로그에는 그 오류가 다시 없었고, 이후 소스에서는 Java 저장소의 로컬 경로 선택과 DB 초기화 실패시 Java 등록 유지를 보완했다. **후속 소스의 Ctrl+클릭 입력은 설치본에서 아직 확인하지 않았다.** [시작 오류와 설치 범위](desktop-0340-package-verification-20261203.md) · [Java 소스 수정](java-ctrl-click-storage-source-20261203.md)

Desktop Windows 키맵은 JetBrains 2026.3 공식 Windows 요약표의 고유 입력·동작 400쌍을 추적한다. 이 요약표 밖의 공식 도움말 입력 후보도 최소 34개다. 기존 릴리스의 연결·입력 기록은 400개지만 **현재 0.28.1 설치본에서 같은 400개를 다시 눌러 열린 화면과 결과까지 확인한 수는 0개**다. Settings의 전체 Keymap 수와 포커스별 충돌·원본 UI 결과를 다시 대조한다. [키맵 목록](windows-keymap-audit.json) · [현재 설치본 재감사](keymap-current-audit-20261202.md) · [요약표 밖 키 조사](keymap-complete-scope-audit-20261202.md)

| 이전 확장 범위 판정 | 항목 수 |
| --- | ---: |
| 구현 | 199 |
| 부분 구현 | 5 |
| 미구현 | 0 |
| VS Code 재사용 | 12 |
| 지원 미확인 | 0 |
| 호스트 구조 제약 | 0 |

기존 개수 기반 가중 점수는 중단했다. 216개 항목만으로 화면 배치, View 설정, 팝업, 작업 흐름, 원본 제품과의 동등성을 완료율로 표현할 수 없기 때문이다. 설치본에서 직접 확인한 경로와 남은 범위는 [제품 사용 흐름 기준](product-parity-baseline.md)에 기록한다.

v0.176에서는 저장 스냅샷끼리 비교하고, 저장된 원본 연결을 현재 대상과 비교하며, 선택한 추가 변경의 SQL을 편집 가능한 초안으로 열 수 있다. 같은 스키마에서 명시적으로 매핑한 컬럼의 트리거 참조도 검토한다. 이번 변경은 정적 분석과 오프라인 테스트로 검증했다. 등급 변경은 0개이며 가중 점수는 213점이다.

v0.176.1에서는 필요한 변경을 선택 화면에서 찾기 쉽게 표시하고, SQL 초안과 적용 확인에 대상 서버를 표시한다. 로컬 JPA 관찰기 테스트의 기대값을 현재 응답에 맞췄다.

v0.176.2에서는 결과 그리드의 셀을 방향키로 이동한다. SQL NULL 편집은 체크박스에 포커스를 두며, 취소하거나 값을 스테이징하면 같은 셀로 돌아간다.

v0.177에서는 상태 표시줄에서 IntelliJ IDEA와 DataGrip 작업 모드를 선택한다. Rocketbrain 사이드바가 Java·Spring 또는 DB·SQL 도구로 바뀌고 선택은 워크스페이스별로 저장된다. 두 제품의 전체 창과 도킹을 재현하는 항목의 판정은 호스트 구조 제약으로 유지한다.

v0.177.1에서는 Java 엔진이 시작될 때 기본 정의 이동 요청을 연결하고, Java Projects 화면에 첫 설정 동작을 표시한다. 216개 항목의 편집기·뷰·메뉴·명령 경로와 검증 근거는 [UI 접근 경로 검수](ui-reachability-audit.md)에 기록한다.

v0.178에서는 상단 편집기, 왼쪽 도구 창과 개체 메뉴, 하단 결과 그리드에서 기존 기능을 실행하는 버튼을 추가했다. 배치 판정은 실제 버튼과 메뉴가 나타나는 영역을 기준으로 한다. [배치 기준과 이번 변경](ui-reachability-audit.md#작업-화면의-버튼과-메뉴)

v0.179에서는 Java 코드·리팩터링·프로젝트·Spring 도구와 SQL 콘솔·DB 개체·결과 화면의 메뉴 위치를 보완했다. SQL 문장이 끝난 줄에서 세미콜론 바로 뒤의 `Ctrl+Enter`도 그 문장을 실행한다. 설치본의 조작 검증과 아직 확인이 필요한 조건은 [화면 배치와 입력](ui-reachability-audit.md#v0179-화면-배치와-입력)에 기록한다.

Rocketbrain Desktop 0.1.0-preview.1은 v0.179.1을 내장한 별도 Windows 앱이다. 상단 작업창에서 Java·DB 모드와 실행 도구를 열고 DB 탐색기와 하단 결과 패널을 표시한다. 216개 비교표의 가중치는 확장 기준을 유지한다. [독립 앱 시제품](desktop-preview.md)

Rocketbrain Desktop 0.2.0-preview.1은 모드 전용 상단과 도구창을 사용한다. Java 모드에서는 프로젝트, Structure, 실행 도구, Java Setup을 배치한다. Database 모드에서는 연결, SQL 콘솔, 데이터베이스 탐색기, 결과 편집을 배치한다. 상단에서 GitHub Releases의 Windows 업데이트를 확인한다. 각 행의 `desktopPreview`에서 적용 작업과 검증 근거를 확인할 수 있다. 가중 점수는 213점이다. [작업창·설정·업데이트](desktop-workspace.md) · [화면 관찰과 구현 기준](desktop-interface-observations.md) · [설치본 검증](desktop-workspace-verification.json)

Desktop 0.2.0-preview.2에서는 Java와 Database 도구를 왼쪽 버튼으로 열고 닫는다. 상단 실행과 빌드 동작은 그대로 사용하며, 도구창을 여는 버튼은 왼쪽에서 찾는다. 비교표의 가중 점수는 213점이다. [왼쪽 도구창 관찰 및 확인 기준](desktop-left-tool-windows.md)

Desktop 0.2.0-preview.3에서는 기본 작업창을 Java·SQL에 맞추고 대응 기능을 IntelliJ·DataGrip Windows 기본 키 조합으로 연결한다. 호스트 전용 진입점과 별도 실험 기능을 제외한다. AI·ACP·MCP 관련 다섯 행은 Desktop에서 범위 보류로 기록한다. 표의 213점은 VSIX 기준 집계다. [Desktop 작업 범위와 키맵](desktop-profile.md)

Desktop 0.2.0-preview.4는 화면별 Windows 키맵을 보완한다. Java 소스와 테스트 사이 이동, 중단된 디버그 프레임의 식 평가, DB 탐색기와 결과 그리드의 입력을 추가했다. 키맵 우선 검수 69개 가운데 59개를 연결했다. [화면별 키맵 검수표](desktop-keymap.md)

Desktop 0.3.0-preview.1에서는 SQL 편집기에서 F4로 참조한 객체의 데이터를 열고, 결과창에서 Ctrl+F2로 그 결과를 실행 중인 쿼리를 취소한다. Java에서는 Shift+F7로 여러 호출 가운데 들어갈 대상을 고른다. 우선 검수 항목 69개 가운데 62개가 연결됐다. [화면별 키맵 검수표](desktop-keymap.md)

Desktop 0.4.0-preview.1에서는 Ctrl+Shift+F12로 양쪽 도구창과 하단 패널을 숨기고 복원한다. DB 탐색기의 Ctrl+F2는 선택한 소스 연결을 해제하고, Java 디버거의 Alt+Shift+F7은 한 번의 스텝에 한해 필터를 무시한다. 우선 키맵 69개 중 65개를 연결했다. [화면별 키맵 검수표](desktop-keymap.md)

Desktop 0.5.0-preview.1에서는 Ctrl을 두 번 눌러 Java 실행 구성과 빌드 작업을 찾는다. DB 작업창에서 행 값을 검색하고 SQL 실행 출력을 보며, 수동 모드 그리드에서 검토한 변경을 제출하고 커밋한다. 우선 키맵 69개를 모두 연결했다. [화면별 키맵 검수표](desktop-keymap.md)

Desktop 0.6.0-preview.1에서는 Ctrl+Alt+M으로 Java 메서드를 추출하고, Alt+↓와 Alt+↑로 메서드나 생성자 사이를 이동한다. DB에서는 탐색기, SQL 편집기, 결과 그리드가 초점에 맞게 실행·새로고침·입력 키를 처리한다. 검수 목록은 기존 69개에서 72개로 늘었다. [화면별 키맵 검수표](desktop-keymap.md)

Desktop 0.7.0은 Java 변수·필드 추출, 메서드 호출 인라인, 이동 키와 Java·SQL의 Ctrl+B 전환을 연결했다. MySQL·MariaDB 설치 검수에서는 탐색기와 그리드의 입력, NULL·DEFAULT의 검토와 커밋을 확인했다. IDEA-027은 메서드 인라인이 확인된 범위에 맞춰 부분 구현으로 정정했다. [설치 검증](desktop-keymap-070-verification.json)

Desktop 0.8.0은 편집·탐색·접기·북마크·Git 비교 키를 넓혔다. Java 지역 변수 인라인과 빠른 디버그 평가, SQL 저장 루틴 사용처, SQL 파일 구조, 결과 그리드의 DDL 접근을 연결했다. [설치 검증](desktop-keymap-080-verification.json)

Desktop 0.9.0은 커서와 사각형 선택, 편집기와 도구창 전환, Java·SQL 문장 편집 단축키를 추가했다. [설치 검증](desktop-keymap-090-verification.json)

Desktop 0.10.0은 현재 파일·개체 찾기, 이름으로 Java 검사 실행, Database Run Anything, Java 중단점 편집 키를 추가했다. [설치 검증](desktop-keymap-0100-verification.json)

Desktop 0.11.0은 Java 확장 자동완성·매개변수 도입, SQL 실행 구성, 블록 탐색과 진행 중인 작업 취소를 추가했다. [설치 검증](desktop-keymap-0110-verification.json)

Desktop 0.12.0은 Java 강제 스텝과 Run·Services, SQL 타입 완성, 이름으로 검사 실행, 저장 루틴 리팩터링 키를 추가했다. [설치 검증](desktop-keymap-0120-verification.json)

Desktop 0.13.0은 현재 Java 실행·디버깅, Java 강제 커서 실행, SQL 파일 이동과 Oracle 기본 디버거 키를 추가했다. [설치 검증](desktop-keymap-0130-verification.json)

Desktop 0.14.0은 Java 일회용 중단점, SQL 자동완성·루틴 편집, 파일 경로 동작과 Oracle 강제 디버깅을 보완했다. [설치 검증](desktop-keymap-0140-verification.json)

Desktop 0.15.0에서 Oracle 디버거와 Database Agent Sessions를 열고, Java·SQL 편집기의 이동·접기를 확인했다. [설치 검증](desktop-keymap-0150-verification.json)

Desktop 0.16.0은 Oracle 세션 연결·식 평가, Java 구문 요소와 매개변수 편집, SQL 열·루틴 편집을 보완했다. [설치 검증](desktop-keymap-0160-verification.json)

Desktop 0.17.0은 Database 생성, Java 구문 감싸기, 실행 중인 테스트·가져오기 중지와 최근 변경 보기를 보완했다. [설치 검증](desktop-keymap-0170-verification.json)

Desktop 0.18.0은 Java·SQL 편집과 클립보드 이력, Oracle 중단점 속성을 보완했다. [설치 검증](desktop-keymap-0180-verification.json)

Desktop 0.19.0은 들여쓰기와 외부 수정 이력, Java 완성, SQL 리팩터링과 Oracle 식 평가를 확장했다. [설치 검증](desktop-keymap-0190-verification.json)

Desktop 0.20.0은 이름별 검사와 Java 인스턴스 인라인, SQL 요소 이동과 Oracle 프로시저 호출을 확장했다. [설치 검증](desktop-keymap-0200-verification.json)

Desktop 0.21.0은 Java 상속 멤버와 문장 완성, 저장 함수 시그니처 및 Oracle 패키지 디버깅을 확장했다. [설치 검증](desktop-keymap-0210-verification.json)

Desktop 0.22.0은 Java 인수 감싸기와 클래스 간 인라인, SQL 루틴의 타입과 반복문 리팩터링, Oracle 패키지 디버깅을 확대했다. [설치 검증](desktop-keymap-0220-verification.json)

Desktop 0.23.0은 Java 기대 타입 자동완성, SQL 분기에서 변수 추출, Oracle 식 평가와 레코드 빠른 평가를 확대했다. [설치 검증](desktop-keymap-0230-verification.json)

Desktop 0.24.0은 데이터 소스 전용 콘솔의 로컬 타입 자동완성을 열과 저장 루틴에서 검증했다. [설치 검증](desktop-keymap-0240-verification.json)

Desktop 0.25.0에서는 Java Project와 Database Explorer를 분리하고, 상단 프로젝트·브랜치·실행 구성과 View/Window 도구창 메뉴를 추가했다. 설치본에서 이름 붙인 레이아웃의 저장·전환과 이름 없는 사이드바 위치·폭의 모드별 복원·재시작을 확인했다. MySQL·MariaDB의 저장 프로필에서 SQL 콘솔과 결과 그리드로 가는 경로도 확인했다. 도구창별 독립 도킹·크기·보기 방식과 원본의 전체 화면 흐름은 부분 구현이다. [대조 기준](product-parity-baseline.md) · [관찰 기록](ui-reference-observations-20261201.md)

| ID | 제품 | 기능 | 이전 확장 범위 판정 |
| --- | --- | --- | --- |
| IDEA-001 | IntelliJ IDEA | IDE 전체 배치·도킹·네이티브 화면 | 부분 구현 |
| IDEA-002 | IntelliJ IDEA | 프로젝트·패키지·모듈 탐색 | 구현 |
| IDEA-003 | IntelliJ IDEA | Search Everywhere 통합 검색 | 구현 |
| IDEA-004 | IntelliJ IDEA | 최근 파일·편집 위치·뒤로/앞으로 | VS Code 재사용 |
| IDEA-005 | IntelliJ IDEA | 다중 커서·열 선택·일괄 편집 | VS Code 재사용 |
| IDEA-006 | IntelliJ IDEA | 의미 기반 선택 확장·축소 | 구현 |
| IDEA-007 | IntelliJ IDEA | 문맥·타입 기반 코드 완성 | 구현 |
| IDEA-008 | IntelliJ IDEA | 파라미터 정보·빠른 문서 | 구현 |
| IDEA-009 | IntelliJ IDEA | Live Templates·Postfix 완성 | 구현 |
| IDEA-010 | IntelliJ IDEA | 코드 포맷·EditorConfig | 구현 |
| IDEA-011 | IntelliJ IDEA | 자동 import·사용하지 않는 import 정리 | 구현 |
| IDEA-012 | IntelliJ IDEA | 인레이 힌트·의미 강조 | 구현 |
| IDEA-013 | IntelliJ IDEA | 로컬 변경 이력·삭제 복구 | 부분 구현 |
| IDEA-014 | IntelliJ IDEA | 새 파일 템플릿 | 구현 |
| IDEA-015 | IntelliJ IDEA | 선언·타입·구현·상위 메서드 이동 | 부분 구현 |
| IDEA-016 | IntelliJ IDEA | Find Usages·참조 탐색 | 구현 |
| IDEA-017 | IntelliJ IDEA | 호출 계층 | 구현 |
| IDEA-018 | IntelliJ IDEA | 타입·상속 계층 | 구현 |
| IDEA-019 | IntelliJ IDEA | Structure·현재 파일 기호 | 구현 |
| IDEA-020 | IntelliJ IDEA | 정적 Data Flow to/from Here | 구현 |
| IDEA-021 | IntelliJ IDEA | 구조 검색·치환 | 구현 |
| IDEA-022 | IntelliJ IDEA | 소스 연동 UML 클래스 다이어그램 | 구현 |
| IDEA-023 | IntelliJ IDEA | 모듈·패키지 의존성과 순환 분석 | 구현 |
| IDEA-024 | IntelliJ IDEA | 기호·패키지 이름 변경 | 구현 |
| IDEA-025 | IntelliJ IDEA | 변수·상수·필드 추출 | 구현 |
| IDEA-026 | IntelliJ IDEA | 메서드 추출 | 구현 |
| IDEA-027 | IntelliJ IDEA | 변수·메서드 인라인 | 부분 구현 |
| IDEA-028 | IntelliJ IDEA | 클래스·멤버 이동 | 구현 |
| IDEA-029 | IntelliJ IDEA | Change Signature·파라미터 전파 | 구현 |
| IDEA-030 | IntelliJ IDEA | Safe Delete | 구현 |
| IDEA-031 | IntelliJ IDEA | 인터페이스 추출 | 구현 |
| IDEA-032 | IntelliJ IDEA | 멤버 Pull Up·Push Down | 구현 |
| IDEA-033 | IntelliJ IDEA | 리팩터링 미리보기·충돌·일괄 undo | 구현 |
| IDEA-034 | IntelliJ IDEA | 람다·익명 클래스·루프 변환 | 구현 |
| IDEA-035 | IntelliJ IDEA | 생성자·접근자·equals·delegate 생성 | 구현 |
| IDEA-036 | IntelliJ IDEA | 실시간 Java/Kotlin 오류·null 검사 | 구현 |
| IDEA-037 | IntelliJ IDEA | Intention·Quick Fix·코드 정리 | 구현 |
| IDEA-038 | IntelliJ IDEA | 프로젝트 검사·스코프·심각도 프로필 | 구현 |
| IDEA-039 | IntelliJ IDEA | 중복 코드 감지 | 구현 |
| IDEA-040 | IntelliJ IDEA | 의존성 취약점·취약 API 사용 분석 | 구현 |
| IDEA-041 | IntelliJ IDEA | Qodana·CI 품질 게이트 연결 | 구현 |
| IDEA-042 | IntelliJ IDEA | Java 버전·JDK·언어 수준 | 부분 구현 |
| IDEA-043 | IntelliJ IDEA | Java와 Kotlin 혼합 프로젝트 | 구현 |
| IDEA-044 | IntelliJ IDEA | Kotlin JVM 코드 지원 | 구현 |
| IDEA-045 | IntelliJ IDEA | Kotlin Multiplatform·Compose 개발 | 구현 |
| IDEA-046 | IntelliJ IDEA | Scala·sbt 개발 | 구현 |
| IDEA-047 | IntelliJ IDEA | Groovy·Spock·콘솔 | 구현 |
| IDEA-048 | IntelliJ IDEA | 외부 라이브러리 소스·바이트코드 디컴파일 | 구현 |
| IDEA-049 | IntelliJ IDEA | Scratch·JShell 실험 코드 | 구현 |
| IDEA-050 | IntelliJ IDEA | 어노테이션 프로세서·Lombok 생성 코드 | 구현 |
| IDEA-051 | IntelliJ IDEA | Spring Initializr 프로젝트 생성 | 구현 |
| IDEA-052 | IntelliJ IDEA | 기존 프로젝트 starter 편집 | 구현 |
| IDEA-053 | IntelliJ IDEA | Bean·Autowiring 분석·빠른 수정 | 구현 |
| IDEA-054 | IntelliJ IDEA | Bean의 논리 구조·의존성 그래프 | 구현 |
| IDEA-055 | IntelliJ IDEA | Application Context·분석용 프로필 | 구현 |
| IDEA-056 | IntelliJ IDEA | Boot properties·YAML 메타데이터 | 구현 |
| IDEA-057 | IntelliJ IDEA | Actuator 런타임 Bean·Health·Mappings | 구현 |
| IDEA-058 | IntelliJ IDEA | Spring 디버거의 실제 설정값·출처 | 구현 |
| IDEA-059 | IntelliJ IDEA | Spring Data 파생 메서드·쿼리 | 구현 |
| IDEA-060 | IntelliJ IDEA | JPQL/HQL 작성·JPA Console | 구현 |
| IDEA-061 | IntelliJ IDEA | DB 스키마→JPA 엔티티·매핑 생성 | 구현 |
| IDEA-062 | IntelliJ IDEA | Persistence 트리·엔티티 관계도 | 구현 |
| IDEA-063 | IntelliJ IDEA | Hibernate 디버거·SQL 바인딩·N+1 | 구현 |
| IDEA-064 | IntelliJ IDEA | Spring Security 런타임 진단 | 구현 |
| IDEA-065 | IntelliJ IDEA | MVC·WebFlux·Feign 엔드포인트 탐색 | 구현 |
| IDEA-066 | IntelliJ IDEA | Quarkus·MicroProfile | 구현 |
| IDEA-067 | IntelliJ IDEA | Micronaut 개발 | 구현 |
| IDEA-068 | IntelliJ IDEA | Jakarta EE·애플리케이션 서버 배포 | 구현 |
| IDEA-069 | IntelliJ IDEA | Maven 프로젝트·목표·의존성 | 구현 |
| IDEA-070 | IntelliJ IDEA | Gradle·Kotlin DSL·Task 탐색 | 구현 |
| IDEA-071 | IntelliJ IDEA | 모듈·혼합 빌드·프로젝트 인덱스 | 부분 구현 |
| IDEA-072 | IntelliJ IDEA | 증분 빌드·빌드 도구 위임 | 구현 |
| IDEA-073 | IntelliJ IDEA | 실행 구성·환경·사전 작업·공유 | 구현 |
| IDEA-074 | IntelliJ IDEA | 복수 서비스·Compound·실행 순서 | VS Code 재사용 |
| IDEA-075 | IntelliJ IDEA | JVM 시작·프로세스/원격 연결 | 구현 |
| IDEA-076 | IntelliJ IDEA | 조건·적중 횟수·로그 중단점 | 구현 |
| IDEA-077 | IntelliJ IDEA | 메서드·필드·행 내부 중단점 | 구현 |
| IDEA-078 | IntelliJ IDEA | 예외 종류·Caught/Uncaught 필터 | 구현 |
| IDEA-079 | IntelliJ IDEA | Smart Step·라이브러리 필터·비동기 스택 | 구현 |
| IDEA-080 | IntelliJ IDEA | 표현식 평가·Watch·변수 수정·프레임 | 구현 |
| IDEA-081 | IntelliJ IDEA | HotSwap·변경 클래스 재적용 | 구현 |
| IDEA-082 | IntelliJ IDEA | Java Stream 값 변환 시각화 | 구현 |
| IDEA-083 | IntelliJ IDEA | Kotlin 코루틴 상태·생성 스택 | 구현 |
| IDEA-084 | IntelliJ IDEA | JUnit·TestNG 발견·실행·디버그 | 구현 |
| IDEA-085 | IntelliJ IDEA | 테스트 결과·실패 diff·재실행 | 구현 |
| IDEA-086 | IntelliJ IDEA | 코드 커버리지·분기·테스트별 커버 | 구현 |
| IDEA-087 | IntelliJ IDEA | CPU·할당·JFR 프로파일 | 구현 |
| IDEA-088 | IntelliJ IDEA | 힙 덤프·메모리 누수 분석 | 구현 |
| IDEA-089 | IntelliJ IDEA | 스레드·가상 스레드·덤프 분석 | 구현 |
| IDEA-090 | IntelliJ IDEA | Git 변경·부분 stage·blame·기록 | VS Code 재사용 |
| IDEA-091 | IntelliJ IDEA | Changelist·작업 컨텍스트 | 구현 |
| IDEA-092 | IntelliJ IDEA | Shelf·Stash·선택 변경 보관 | 구현 |
| IDEA-093 | IntelliJ IDEA | Branch·Rebase·Merge 충돌 해결 | VS Code 재사용 |
| IDEA-094 | IntelliJ IDEA | Git Worktree·작업별 프로젝트 설정 | 구현 |
| IDEA-095 | IntelliJ IDEA | GitHub PR·GitLab MR 리뷰 | 구현 |
| IDEA-096 | IntelliJ IDEA | SSH 원격 개발 | 부분 구현 |
| IDEA-097 | IntelliJ IDEA | WSL 실행·개발 | 부분 구현 |
| IDEA-098 | IntelliJ IDEA | Dev Container 환경 | 부분 구현 |
| IDEA-099 | IntelliJ IDEA | Docker·Compose·Registry 관리 | 구현 |
| IDEA-100 | IntelliJ IDEA | Kubernetes·Helm·클러스터 탐색 | 구현 |
| IDEA-101 | IntelliJ IDEA | 내장 터미널·셸·세션 | VS Code 재사용 |
| IDEA-102 | IntelliJ IDEA | HTTP 요청·환경·인증·검증 스크립트 | 구현 |
| IDEA-103 | IntelliJ IDEA | OpenAPI·Swagger 편집·미리보기·코드 생성 | 구현 |
| IDEA-104 | IntelliJ IDEA | GraphQL·gRPC·WebSocket 클라이언트 | 구현 |
| IDEA-105 | IntelliJ IDEA | IDE 안의 DB 연결·SQL·데이터 편집 | 구현 |
| IDEA-106 | IntelliJ IDEA | JavaScript·TypeScript·Node/브라우저 디버그 | VS Code 재사용 |
| IDEA-107 | IntelliJ IDEA | React·Angular·Vue 프레임워크 | 구현 |
| IDEA-108 | IntelliJ IDEA | HTML·CSS/SCSS·Emmet·Preview | VS Code 재사용 |
| IDEA-109 | IntelliJ IDEA | Python 언어·환경·디버그 | 구현 |
| IDEA-110 | IntelliJ IDEA | Jupyter Notebook·커널·셀 디버그 | 구현 |
| IDEA-111 | IntelliJ IDEA | 원격 파일 배포·SFTP/FTPS/WebDAV | 구현 |
| IDEA-112 | IntelliJ IDEA | 설정·스타일·프로필 동기화 | VS Code 재사용 |
| IDEA-113 | IntelliJ IDEA | IDE 키맵·동작 컨텍스트·테마 | 부분 구현 |
| IDEA-114 | IntelliJ IDEA | 플러그인 설치·호환·갱신 | VS Code 재사용 |
| IDEA-115 | IntelliJ IDEA | AI 완성·채팅·프로젝트 문맥 | 미구현 |
| IDEA-116 | IntelliJ IDEA | Air·ACP 에이전트·병렬 작업 | 미구현 |
| IDEA-117 | IntelliJ IDEA | IDE 기능을 MCP 도구로 제공 | 미구현 |
| IDEA-118 | IntelliJ IDEA | 프로젝트 신뢰·제한 모드 | 부분 구현 |
| IDEA-119 | IntelliJ IDEA | 문자열 안 SQL/정규식/HTML 언어 주입 | 구현 |
| IDEA-120 | IntelliJ IDEA | JavaFX·FXML·Scene Builder·패키징 | 구현 |
| DG-001 | DataGrip | MySQL 데이터 소스 생성·연결 검사 | 구현 |
| DG-002 | DataGrip | MariaDB 전용 지원 | 구현 |
| DG-003 | DataGrip | 다중 SQL·NoSQL DBMS 드라이버 | 부분 구현 |
| DG-004 | DataGrip | 사용자 JDBC JAR·드라이버 클래스 추가 | 구현 |
| DG-005 | DataGrip | 드라이버 버전 교체·추가 라이브러리 | 구현 |
| DG-006 | DataGrip | 사용자·비밀번호·무인증 모드 | 구현 |
| DG-007 | DataGrip | 비밀정보 저장·저장하지 않기 | 구현 |
| DG-008 | DataGrip | TLS CA·호스트 검증 | 구현 |
| DG-009 | DataGrip | 클라이언트 인증서·truststore | 구현 |
| DG-010 | DataGrip | SSH 터널·키·agent 인증 | 구현 |
| DG-011 | DataGrip | Unix socket·Windows named pipe | 구현 |
| DG-012 | DataGrip | 클라우드 DB 접속·토큰 인증 범위 | 부분 구현 |
| DG-013 | DataGrip | 초기 SQL·keep-alive·idle timeout | 구현 |
| DG-014 | DataGrip | 연결 그룹·환경 색상 | 구현 |
| DG-015 | DataGrip | 연결 복제·가져오기·공유 | 부분 구현 |
| DG-016 | DataGrip | 연결·테이블 읽기 전용 보호 | 구현 |
| DG-017 | DataGrip | introspection 대상 schema 선택 | 부분 구현 |
| DG-018 | DataGrip | 로컬 메타데이터 cache·오프라인 재사용 | 구현 |
| DG-019 | DataGrip | 전체·증분·객체별 refresh | 구현 |
| DG-020 | DataGrip | 이름 우선·지연 상세 로딩 | 구현 |
| DG-021 | DataGrip | 시스템 schema minicatalog | 구현 |
| DG-022 | DataGrip | 객체 이름·DDL·파일 검색 | 구현 |
| DG-023 | DataGrip | DDL·object source 보기 | 구현 |
| DG-024 | DataGrip | 루틴·인덱스·트리거·MariaDB package | 구현 |
| DG-025 | DataGrip | 실제 FK 없는 관계 정의 | 구현 |
| DG-026 | DataGrip | virtual view·virtual column | 구현 |
| DG-027 | DataGrip | schema-aware 이름·열 완성 | 구현 |
| DG-028 | DataGrip | FK 기반 JOIN/ON 자동 생성 | 구현 |
| DG-029 | DataGrip | SELECT·INSERT·GROUP BY 필드 목록 완성 | 구현 |
| DG-030 | DataGrip | alias·약어·함수 구문 완성 | 구현 |
| DG-031 | DataGrip | MySQL/MariaDB dialect별 구문·키워드 | 구현 |
| DG-032 | DataGrip | 파일·폴더별 SQL resolution scope | 구현 |
| DG-033 | DataGrip | 현재 스크립트의 DDL 변화 인식 | 구현 |
| DG-034 | DataGrip | 실시간·범위별 정적 검사 | 구현 |
| DG-035 | DataGrip | 위험한 UPDATE/DELETE 경고 | 구현 |
| DG-036 | DataGrip | schema-aware quick-fix·의도 동작 | 구현 |
| DG-037 | DataGrip | 테이블·열·alias 의미적 Rename | 구현 |
| DG-038 | DataGrip | 의미적 Find Usages·영향 추적 | 구현 |
| DG-039 | DataGrip | SQL 참조→정의·DDL·빠른 설명 | 구현 |
| DG-040 | DataGrip | dialect별 SQL formatting | 구현 |
| DG-041 | DataGrip | live template·snippet·문맥 변수 | 구현 |
| DG-042 | DataGrip | 문자열 안 SQL/JSON 언어 주입 | 구현 |
| DG-043 | DataGrip | 쿼리 parameter 입력·재사용 | 구현 |
| DG-044 | DataGrip | 현재 문장·선택 SQL 실행 | 구현 |
| DG-045 | DataGrip | 전체 스크립트·batch·오류 처리 | 구현 |
| DG-046 | DataGrip | 같은 세션·temporary table 상태 유지 | 구현 |
| DG-047 | DataGrip | 세션 공유·전용·introspection 분리 | 구현 |
| DG-048 | DataGrip | 수동 commit/rollback·auto-commit 전환 | 구현 |
| DG-049 | DataGrip | 트랜잭션 격리 수준 선택 | 구현 |
| DG-050 | DataGrip | 실행 취소·connection 종료 | 구현 |
| DG-051 | DataGrip | 쿼리 이력·검색·재실행 | 구현 |
| DG-052 | DataGrip | 전체 SQL 로그·메타데이터 요청 기록 | 구현 |
| DG-053 | DataGrip | 즐겨찾기·저장 쿼리·다시 실행 | 구현 |
| DG-054 | DataGrip | 여러 result set·탭 유지·고정 | 구현 |
| DG-055 | DataGrip | EXPLAIN 원본·tree/table | 구현 |
| DG-056 | DataGrip | 시각 실행 계획·cost graph | 구현 |
| DG-057 | DataGrip | EXPLAIN ANALYZE 실제 실행 통계 | 구현 |
| DG-058 | DataGrip | 편집기 안 결과·SQL notebook 대안 | 부분 구현 |
| DG-059 | DataGrip | 페이지 이동·row limit·지연 조회 | 구현 |
| DG-060 | DataGrip | 서버 정렬·다중 column 정렬 | 구현 |
| DG-061 | DataGrip | WHERE·column filter·검색·저장 filter | 구현 |
| DG-062 | DataGrip | 셀 직접 편집·저장·충돌 확인 | 구현 |
| DG-063 | DataGrip | pending DML 미리보기·변경 되돌리기 | 구현 |
| DG-064 | DataGrip | 행 추가·삭제·복제·일괄 붙여넣기 | 구현 |
| DG-065 | DataGrip | NULL·긴 text·JSON·binary 값 편집 | 구현 |
| DG-066 | DataGrip | FK 따라 관련 행으로 이동 | 구현 |
| DG-067 | DataGrip | record·tree·text·transpose 보기 | 구현 |
| DG-068 | DataGrip | 컬럼 고정·숨김·순서·폭 조절 | 구현 |
| DG-069 | DataGrip | CSV/TSV·clipboard 내보내기 | 구현 |
| DG-070 | DataGrip | INSERT/JSON/Excel 등 출력 형식 | 구현 |
| DG-071 | DataGrip | 사용자 data extractor 스크립트 | 구현 |
| DG-072 | DataGrip | CSV/Excel import·column/type mapping | 부분 구현 |
| DG-073 | DataGrip | 다른 DB/table로 데이터 복사 | 구현 |
| DG-074 | DataGrip | native dump·restore 도구 통합 | 구현 |
| DG-075 | DataGrip | table·view·materialized view·query result 데이터 차이 보기 | 부분 구현 |
| DG-076 | DataGrip | 그리드 결과 차트·집계 | 구현 |
| DG-077 | DataGrip | 지리 데이터 지도 보기 | 구현 |
| DG-078 | DataGrip | table create/alter 시각 designer | 구현 |
| DG-079 | DataGrip | PK·FK·index·제약조건 편집 | 구현 |
| DG-080 | DataGrip | 사용자·역할·권한 관리 | 구현 |
| DG-081 | DataGrip | routine·view source 수정·deploy | 구현 |
| DG-082 | DataGrip | 서로 다른 서버 schema/object 구조 diff | 구현 |
| DG-083 | DataGrip | 선택 변경의 migration DDL 생성·검토·실행 | 부분 구현 |
| DG-084 | DataGrip | DDL 파일을 가상 DB 의미 모델로 사용 | 구현 |
| DG-085 | DataGrip | DB schema→정렬된 DDL 파일·VCS | 구현 |
| DG-086 | DataGrip | live schema ERD 생성·관계 탐색 | 구현 |
| DG-087 | DataGrip | diagram 출력·레이아웃 보존 | 구현 |
| DG-088 | DataGrip | SQL 파일 Git·diff·변경 검토 | VS Code 재사용 |
| DG-089 | DataGrip | schema 문맥의 자연어 SQL·설명 | 미구현 |
| DG-090 | DataGrip | 외부 AI용 DB MCP·권한·결과 제공 | 미구현 |
| DG-091 | DataGrip | 2026.3 Air·여러 agent 작업 검토 | 미구현 |
| DG-092 | DataGrip | 서로 다른 data source의 cross-database SQL | 구현 |
| DG-093 | DataGrip | DuckDB dialect·함수·introspection | 구현 |
| DG-094 | DataGrip | 미실행 SQL·최근 파일·Local History 복원 | 구현 |
| DG-095 | DataGrip | DataGrip 전체 창·도구창의 정확한 배치 | 부분 구현 |
| DG-096 | DataGrip | SQL 단축키·명령·결과 panel 이동 | 부분 구현 |
