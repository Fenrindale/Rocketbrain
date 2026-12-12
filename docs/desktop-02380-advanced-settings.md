# Desktop 0.238.0 Settings > Advanced Settings 원본 행 전체, Add New Scope 창 크기

0.238.0에서는 Advanced Settings 페이지에 원본의 행을 모두 넣었다. DataGrip 모드는 DataGrip의 27개 섹션과 114개 행, IntelliJ IDEA 모드는 IDEA의 40개 섹션과 147개 행이다. 페이지 위에 검색 칸과 Show modified only가 있다. 0.237.0 설치본에서 찾은 Add New Scope 창 크기 문제도 고쳤다.

## 원본 기록

- `orig-dg/settings-advanced-rows-0237.txt`, `orig-idea/settings-advanced-rows-0237.txt`: 각 원본 페이지의 컴포넌트 목록이다. 섹션 이름, 행 이름, 칸의 값이 순서대로 있다.
- `orig-dg/advanced-0237/s01.png`~`s43.png`, `orig-idea/advanced-0237/s01.png`~`s50.png`: 페이지의 검색 칸에 섹션 이름이나 행 이름 일부를 넣어 찍은 화면이다. 체크 상태, 목록 값, 행 아래 설명, 칸 뒤 단위(days, lines, ms 등)를 여기서 읽었다. 원본은 Tab으로 화면이 내려가지 않아 검색으로 섹션을 하나씩 보았다. 체크 상자에는 Space를 보내지 않았고 Apply와 OK는 누르지 않았다.
- 검색 동작: 섹션 이름으로 찾으면 그 섹션 전체가 보인다. 단어는 어간으로 찾는다(Terminal이 "process termination"을, Tool Windows가 "Commit tool window"를 찾는다). 찾은 부분은 이름 안에서 표시된다. 아무것도 없으면 가운데에 "Nothing found"가 보인다. 검색 칸에 글이 있을 때 Escape는 글만 지우고, 다음 Escape가 창을 닫는다.
- 두 제품에 같이 있는 행은 값도 같았다. 다른 것은 Database > "Open file as table if detected by scripted loader"(DataGrip All, IDEA Table-first formats) 하나다.

## 0.237.0까지

행이 두 개(Editor Tabs의 편집기 탭 두 번 클릭, Find / Replace의 미리보기 결과 수)와 "Other advanced options are not available yet." 안내 글뿐이었다. 섹션 이름이 원본의 Find/Replace가 아니라 Find / Replace였다. 편집기 탭 두 번 클릭 행은 기본이 꺼져 있었다.

## 바꾼 것

- 원본의 모든 섹션과 행이 원본 순서로 있다. 한 제품에만 있는 행은 그 모드에서만 보인다. 행이 없는 섹션(Container Environments: WSL, Docker)은 제목만 있다.
- Rocketbrain 동작이 있는 두 행만 켜져 있다. 나머지는 원본 값을 보이고 비활성이다.
- 원본에서 행 아래에 보이는 설명은 그대로 행 아래에 있고, 칸 뒤 단위도 있다.
- 편집기 탭 두 번 클릭(Perform 'Hide All Tool Windows' / 'Restore Windows' with double-click on editor tab)이 원본처럼 기본으로 켜져 있다. 이 값을 끈 적이 있는 프로필은 그대로 꺼져 있다.
- 페이지 위 검색 칸("Search advanced settings")은 원본처럼 행 이름이나 섹션 이름으로 찾고 찾은 부분을 표시한다. 글을 쓰는 동안 포커스는 검색 칸에 남는다. 글이 있으면 오른쪽에 지우기 단추가 있다. 결과가 없으면 "Nothing found"가 보인다.
- Show modified only는 기본값에서 바뀐 행만 보인다. Apply 전의 변경도 바뀐 것으로 친다.
- 안내 글이 없다.
- Scopes의 Add New Scope 창이 원본처럼 작은 창(너비 420px, 내용 높이)이고 안쪽 여백이 있다. 0.237.0에서는 설정 창 크기의 큰 대화상자로 열렸다.

## 시험

- `test/desktop-workbench-advanced-settings.test.js`: DataGrip 섹션 27개의 순서, 기록한 값과 비활성 상태, 행 아래 설명과 단위, 두 동작 행의 기본값을 본다. 검색으로 Terminal, Tool Windows, Search Scopes in Find, Container Environments, 없는 글자를 넣었을 때 나오는 섹션, 찾은 부분 표시, 포커스, Escape와 지우기 단추를 본다. Show modified only가 처음에는 아무것도 없고 두 행을 바꾸면 그 두 행만 보이는지, Apply가 저장하는지 본다. IDEA 모드의 섹션 40개와 IDEA에만 있는 값을 본다.
- `test/desktop-workbench.test.js`: Find/Replace 행 시험은 섹션 40개 안에서 행을 찾는다. 편집기 탭 두 번 클릭 시험은 새 프로필에서 두 번 클릭이 도구 창을 숨기는지 먼저 본 뒤, 끈 프로필에서 이전 흐름을 확인한다. Scopes 시험은 Add New Scope 창의 너비, 높이, 여백 규칙을 본다.

## 남은 차이

- 원본은 화면에 없는 말로도 찾는 행이 있다. IDEA에서 "Search Everywhere"로 찾으면 JavaScript and TypeScript의 "Search in library files when "Directory" is selected in Find in Files"도 나오지만 Rocketbrain은 이 행을 찾지 않는다.
- 검색 칸 왼쪽 돋보기의 검색 기록 목록은 넣지 않았다.
- 비활성 목록은 기록한 값 하나만 가진다. 원본 목록의 다른 값은 기록하지 않았다.
- Docker 섹션 설명 안의 주소는 원본에서 링크지만 Rocketbrain에서는 글이다(IDEA 모드).
