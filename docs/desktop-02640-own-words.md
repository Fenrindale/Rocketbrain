# Desktop 0.264.0 설정 창 설명문을 Rocketbrain 문장으로

설정 창의 설명문 가운데 원본 문장을 그대로 옮긴 것을 모두 Rocketbrain 문장으로 바꿨다. 행 이름, 단추, 링크, 탭 이름처럼 이름 구실을 하는 글은 원본과 같게 두었다. 0.263.0 설치본에서 찾은 두 차이(Terminal 페이지가 20px 낮음, Add Wildcard 칸이 좁음)도 고쳤다.

## 찾은 방법

- `desktop/workbench`의 모든 모듈에서 설명문 구실을 하는 문자열을 뽑았다. 대상은 `note`, `description`, `help`, `suffix`, `comment`, 빈 목록 글, 도움말 풍선, 미리 보기 글이다.
- 그 문자열을 원본 관찰 기록(`orig-idea`, `orig-dg`의 `.txt`, `.json`)과 그대로 맞춰 보았다. 40자 넘는 문자열은 속성과 상관없이 따로 맞춰 보고, 이름이 아닌 것만 골랐다.
- 고칠 것은 104곳이었다.
  - Advanced Settings 행 아래 설명 73곳(서로 다른 문장 71개). 0.238.0에서 넣은 것이다.
  - 다른 설정 페이지의 설명과 풍선 31곳: Appearance(Smooth scrolling, Widescreen tool window layout, Compact mode, 다른 도구 창 배경), Auto Import, Editor General의 끌어 놓기와 서식 복사, 파일 패턴 설명, Code Style(들여쓰기 감지, 시각 안내선, EditorConfig, 서식 끄기 패턴), Font(Reader mode, 미리 보기 안내, 굵은 글씨), Actions on Save의 Run code cleanup, Query Execution과 Output and Results, SQL Code Style 이름 규칙 예, 파일 색과 범위 페이지의 안내, 페이지 되돌리기 풍선.
- 바꾼 뒤 같은 방법으로 다시 맞춰 보았다. 남은 일치는 행 이름, 단추, 링크, 단위뿐이다.

## 바꾼 것

- 설명은 무엇을 하는지만 짧게 쓴다. 원본에 없는 동작은 넣지 않았다.
- 줄 바꿈이 자리를 바꾸지 않도록 원래 문장보다 길게 쓰지 않았다. 원래보다 짧아진 문장도 있다.
  - Font의 두 줄은 처음 쓴 문장이 좁은 칸에서 한 줄 더 내려가 배치 시험에 걸렸다. 더 짧게 고쳤다.
- 설명 안의 링크(Docker 문제 주소)와 예시 값(`work=github.example.com` 같은 별칭 예, `80, 120`)은 그대로 두었다.

## 0.263.0 설치본 차이 고침

- 배치 시험이 쓰는 HTML 변환(`test/settings-editor-general-layout.test.js`의 `html`)이 글자와 자식 요소가 함께 있는 요소에서 글자를 버렸다. 프로젝트 표시가 붙은 페이지 제목은 "Tools › Terminal" 글자 뒤에 표시가 붙으므로, 시험에서만 제목이 빈 14px 줄이 되었다. 설치본 제목 줄은 34px라 페이지 전체가 20px 낮았다.
  - 변환이 글자를 자식 앞에 두도록 고쳤다. 다른 배치 시험은 그대로 통과했고, 프로젝트 표시가 있는 Terminal만 달라졌다.
  - Terminal engine 앞의 빈 칸을 빼고, 홀로 선 행도 `lift`로 올라가게 했다. Terminal engine은 2.4px 올라가 원본 61.5에 맞는다.
- Add Wildcard 칸은 원본처럼 오른쪽 끝에 150px로 둔다. 이름은 `New pattern (* and ? allowed):`로 줄이고, 창 양옆 여백은 원본처럼 12px이다.

## 시험

- 바뀐 글을 확인하던 시험 11개 파일을 새 문장으로 고쳤다. `desktop-workbench-advanced-settings`, `desktop-workbench-settings-form`, `settings-page-title-layout`, `desktop-workbench-code-style`, `desktop-workbench-font` 등이다.
- 배치 시험(`settings-editor-general-layout`, `settings-page-title-layout`)이 모두 원본 자리 1.5px 안이다. Add Wildcard 시험에 칸의 x(235)와 폭(150)을 더했다.
- 오프라인 시험 전체: 4,995개 중 4,655개 통과, 338개 건너뜀, 2개 실패. 실패 둘은 전부터 있던 Project Space 관찰 시험이다. 그 뒤 Terminal 자리와 Add Wildcard를 고치고 작업대, 설정, 배치 시험 646개를 다시 돌려 모두 통과했다.

## 남은 차이

- 원본 문장과 그대로 같지 않아도 거의 같은 문장은 이 방법으로 찾지 못한다. 앞으로 새 페이지를 만들 때 설명문은 처음부터 Rocketbrain 문장으로 쓴다.
- 지난 단위 문서의 원본 기록 부분은 원본이 보인 글을 기록한 것이라 그대로 두었다.

## 설치본 결과

- CI 실행 49086983031, 산출물 16665986128. 설치 파일 SHA-256은 `11e524b8d492a96b057cc255495343ab7ff5af198ac64ce3a6b38db3c5ffc54f`이다. 제품 0.264.0, 확장 0.305.123으로 격리 폴더에 설치했다.
- IntelliJ IDEA 모드, 새 프로필 s115, 폴더 `fixtures/filetypes-0262`.
  - Tools › Terminal: Terminal engine 61.5, Command Completion 115.1, Project Settings 332.1, Font Settings 461.5, Application Settings 618.3, Cursor shape 1219.2. 0.263.0 설치본보다 20px 올라가 원본(61.5, 1219.5)과 맞는다.
  - Advanced Settings: `Takes effect after a restart` 둘, `Takes effect after the IDE restarts` 하나가 보이고 `Requires restart`는 없다. Docker 줄 설명이 새 문장이다.
  - Editor › Font: Reader mode 링크 앞이 `Also used by`다.
  - Editor › File Types에서 Text를 고르고 File name patterns의 +를 눌렀다. Add Wildcard 창은 397×132, 이름은 `New pattern (* and ? allowed):`, 칸은 x 235에 폭 150, 가운데가 위에서 66이고 OK가 108이다. Escape로 닫았다.
- DataGrip 모드: Tools › Terminal의 Terminal engine 61.5, Cursor shape 1161.2(원본 1161.5)이고 JDK와 `node_modules/.bin` 줄이 없다. Advanced Settings의 다시 시작 설명 셋이 새 문장이다.
