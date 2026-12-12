# Desktop 0.237.0 Settings > Scopes 원본 배치, 0.236.0 설치본 문제 수정

0.237.0에서는 Database 모드의 Appearance & Behavior > Scopes 페이지를 DataGrip 원본의 배치로 바꿨다. 0.236.0 설치본에서 찾은 Quick Lists의 첫 클릭 문제와 Add Actions to Quick List 창 여백도 고쳤다.

## 원본 기록

- `orig-dg/settings-scopes-0236.png`: 왼쪽 좁은 목록 위에 Add(작은 내림 표시가 있는 +), Delete(−), Copy Configuration, Save As 단추가 있고 목록이 비면 "No scopes added."가 보인다. 오른쪽에는 "Select a scope to view or edit its details here"만 있다. 안내 글 줄은 없다. 단추 줄 끝에 > 표시가 하나 더 있다.
- `orig-dg/settings-scopes-add-popup-0236.png`: 목록에 포커스를 두고 Alt+Insert를 누르면 제목이 Add Scope이고 항목이 Local 하나인 작은 창이 열린다.
- `orig-dg/settings-scopes-add-new-0236.png`: Local을 고르면 Add New Scope 대화상자가 열린다. 정보 아이콘, Name 이름표, "Unnamed"가 골라진 이름 칸, OK, Cancel 순서다.
- 원본 설정 창에서는 OK와 Apply를 누르지 않아, 범위를 만든 뒤의 편집 화면과 Copy Configuration, Save As의 동작은 기록하지 않았다.

## 0.236.0까지

페이지 위에 지원하는 패턴을 설명하는 안내 글이 있었다. 목록 맨 아래 Add Scope 글 단추가 바로 Add Local Scope 대화상자(이름 칸 비어 있음, Cancel, OK 순서)를 열었다. 범위가 없으면 오른쪽에 TODO 필터 안내 글이 보였다. 범위를 지우는 Remove Scope 단추는 편집 칸 아래에 있었다.

## 바꾼 것

- 안내 글이 없다. 설정 트리에서는 이 페이지를 항상 보인다.
- 목록 위에 Add Scope(+), Delete(−), Copy Configuration, Save As 그림 단추가 있다. Copy Configuration과 Save As는 원본 동작을 기록하지 않아 비활성이다. Delete는 범위를 고르면 켜진다. Alt+Insert, Alt+Delete도 같다.
- 목록이 비면 "No scopes added.", 고른 범위가 없으면 오른쪽에 "Select a scope to view or edit its details here"가 보인다.
- Add Scope는 제목이 Add Scope이고 Local 항목 하나가 있는 작은 창을 연다. Local은 Add New Scope 대화상자를 연다. 이름 칸은 "Unnamed"가 골라진 채 시작하고 단추는 OK, Cancel 순서다.
- 범위를 고르면 오른쪽에 이전처럼 Name과 Pattern 칸이 있다. Apply 전에는 저장하지 않는다.
- Quick Lists의 Display name에 쓰면 왼쪽 목록 줄 이름이 바로 바뀌고, 칸을 떠날 때 페이지를 다시 그리지 않는다. 0.236.0에서는 이름을 쓴 직후 동작 +의 첫 클릭이 사라졌다.
- Add Actions to Quick List 창에 안쪽 여백이 있고 트리가 남는 높이를 채운다.

## 시험

- `test/desktop-workbench.test.js`: 빈 페이지의 단추 순서와 비활성 상태, "No scopes added.", 오른쪽 글, 안내 글 없음을 본다. Add Scope 작은 창의 제목과 Local, Add New Scope의 Unnamed와 단추 순서를 본다. 기존 저장, 취소, 저장 실패 시험은 Add Scope → Local과 Delete로 같은 결과를 확인한다.
- `test/desktop-file-colors-settings.test.js`: Scopes에서 범위를 지우는 단추가 Delete다.
- `test/desktop-workbench-quick-lists.test.js`: 이름을 쓰는 대로 목록 줄이 바뀌고, 이름 칸에 change 처리가 없다.

## 남은 차이

- 원본 범위 편집 화면(파일 트리와 Include, Exclude 단추 등)은 기록하지 않아 Name과 Pattern 칸으로 남았다.
- 단추 줄 끝의 > 표시는 무엇을 여는지 기록하지 않아 넣지 않았다.
- Copy Configuration과 Save As는 비활성이다.

## 설치본 결과

GitHub Actions 빌드 48967675856(커밋 11e820b1)의 설치본 0.237.0(확장 0.305.96)을 새 프로필로 열어 Database 모드에서 확인했다. 설치 파일 SHA-256은 9666d148b898fd8ea76d6f83ee288d127621605619e03fb9b653ef6efca044f9이다.

- Ctrl+Alt+S로 설정을 열고 Scopes를 누르자 목록 위 +, −, Copy Configuration, Save As 단추, 목록 가운데 "No scopes added.", 오른쪽 가운데 "Select a scope to view or edit its details here"가 보였다. 안내 글은 없다.
- +를 누르자 단추 바로 아래에 제목 Add Scope와 Local 항목이 있는 작은 창이 열렸다. Local을 누르자 Add New Scope 창이 열리고 이름 칸에 "Unnamed"가 모두 골라진 채 포커스가 있었다.
- 이름을 "QA Scope"로 쓰고 OK를 누르자 목록에 QA Scope가 골라져 생기고 오른쪽에 Name, Pattern 칸, 아래에 "1 pending changes"가 보였다. Apply 뒤 "1 changes applied."였고 설정을 닫았다 다시 열어도 QA Scope가 남아 있었다.
- QA Scope를 고르고 −를 누른 뒤 Apply하자 목록이 "No scopes added."로 돌아가고 "1 changes applied."가 보였다.
- Quick Lists에서 +를 누르고 "QA Tools"를 쓰자 왼쪽 목록 줄 이름이 바로 QA Tools가 됐다. 이어서 동작 +를 한 번 누르자 Add Actions to Quick List 창이 바로 열렸다. 창은 440×640px, 안쪽 여백 12px 14px이고 검색 칸에 포커스가 있었다. 두 창 모두 Cancel로 닫아 저장하지 않았다.

설치본에서 찾은 문제(다음 판에서 고침):

- Add New Scope 창이 설정 창의 큰 대화상자 크기(높이 약 650px)를 그대로 받아 아주 크고, 안쪽 여백이 없어 제목이 창 가장자리에 붙는다. 원본은 419×162px이다.
