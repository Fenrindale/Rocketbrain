# Desktop 0.349.0 Breadcrumbs of the gutter

줄 번호 칸의 Appearance ▸ Breadcrumbs ▸ Top, Bottom, Don't Show가 동작한다. 지금 편집기 파일의 언어에 대해 breadcrumbs를 그 자리에 보이거나 숨긴다. 0.347.0 설치본에서 찾은 Configure Soft Wraps…의 가려진 표시도 고쳤다.

## 원본 기록

- IntelliJ IDEA 2026.3 격리본의 Shape.java에서 줄 번호 칸 메뉴 Appearance ▸ Breadcrumbs는 Top, Bottom, Don't Show 세 행이고, 처음에는 Don't Show에 체크가 있었다(`_local/qa-0349/observed.md`, `orig-idea/pages-0340/br1.png`).
- Top을 누르니 탭 줄 아래, 편집기 글 위에 breadcrumbs 줄이 생겼다(`br6.png`).
- Bottom을 누른 뒤에는 Bottom에 체크가 갔다. 편집기 안이나 아래에 새 줄은 생기지 않았고, 상태 표시줄의 경로는 누르기 전에도 뒤에도 코드 위치까지 보였다(`br0.png`, `br4.png`, `br5-c.png`).
- Bottom, Don't Show 순으로 눌러 처음 상태로 되돌렸다(`br7.png`, `br8.png`).
- 0.347.0 기록의 `g2.png`에서 원본은 Configure Soft Wraps…로 Settings를 열 때 쪽을 움직이지 않았다. 둘째 묶음인 Soft Wraps와 그 표시가 처음부터 보였다.

## 바뀐 것

- 줄 번호 칸(두 모드)의 Appearance ▸ Breadcrumbs ▸ Top, Bottom, Don't Show가 켜졌다.
  - Top과 Bottom은 지금 파일의 언어에 breadcrumbs를 켜고, 자리를 위나 아래로 정한다.
  - Don't Show는 그 언어의 breadcrumbs를 끈다.
  - 체크는 지금 파일의 언어에 맞는 행에 간다.
- 값은 Editor › General › Breadcrumbs 쪽과 같은 설정에 쓴다. 자리(Top/Bottom)는 모든 언어에 하나이고, 언어별 칸은 그 언어의 값이다.
- Configure Soft Wraps…로 연 Settings는 표시한 묶음 이름이 보이지 않을 때만 쪽을 움직이고, 움직여도 위의 제목 띠 아래에 선다.

## 원본과 다른 점과 내가 정한 것

- Rocketbrain의 Bottom은 이전 판부터 편집기 아래에 breadcrumbs 줄을 둔다. 원본 새 UI는 편집기 안에 줄을 두지 않고, 상태 표시줄 경로가 코드 위치까지 보인다. Rocketbrain의 상태 표시줄 경로는 파일까지만 보인다.
- Settings의 Show breadcrumbs가 꺼진 채 Top이나 Bottom을 고르면 그것도 켠다. 원본에서 이 경우는 보지 않았다.
- Don't Show는 그 언어의 값을 지운다. 기본값이 숨김이라 Settings 쪽에서 그 언어 칸을 끈 것과 같다.
- Settings 쪽에 칸이 없는 언어(예: 일반 글)도 그 언어의 값으로 저장한다.
- Breakpoints Over Line Numbers는 아직 꺼져 있다.

## 시험

- `test/desktop-menu-commands.test.js`: Top, Bottom, Don't Show가 Java 값과 자리를 쓰고, 체크할 행을 정한다. Show breadcrumbs가 꺼져 있으면 켠다.
- `test/desktop-workbench.test.js`: 줄 번호 칸의 Breadcrumbs 세 행이 이 동작을 부른다.
- Soft Wraps 묶음이 보이는 자리는 시험용 문서가 쪽을 움직이지 않아 설치본에서만 본다.

## 설치본 결과

설치한 0.349.0(커밋 e7463967)에서 시험용 프로젝트의 Shape.java로 확인했다.

- 줄 번호 칸 메뉴의 Appearance ▸ Breadcrumbs를 여니 Top, Bottom, Don't Show 세 행이 있었고 Don't Show에 체크가 있었다. 원본 처음 상태와 같다.
- Top을 누르니 탭 줄 아래, 편집기 글 위에 "Shape > level()" breadcrumbs 줄이 생겼다. 메뉴를 다시 여니 Top에 체크가 있었다.
- Bottom을 누르니 그 줄이 편집기 아래로 옮겨졌고, 체크도 Bottom으로 갔다.
- Don't Show를 누르니 줄이 사라지고 체크가 Don't Show로 돌아왔다. Java 값도 지워졌다. 자리 값은 시험 뒤 기본값으로 되돌렸다.
- Configure Soft Wraps…로 연 Settings는 쪽을 움직이지 않았다. Mouse Control 묶음이 맨 위에 그대로 있고, 표시된 Soft Wraps 묶음 이름이 그 아래에 보였다. 0.347.0에서 찾은 차이가 없어졌다.
- 다른 점: 줄 번호를 오른쪽 클릭하면 메뉴를 열기 전에 그 줄이 선택됐다(상태 표시줄 14:6 (5 chars)). 원본은 캐럿과 선택을 그대로 둔다. 다음 판에서 고친다.
- 주 메뉴의 켜진 행은 Java 422개(꺼짐 104), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 673개로, 원본 메뉴 행 841개의 80.0%다. 이번 행은 줄 번호 칸 메뉴에 있어 주 메뉴 수는 그대로다.
