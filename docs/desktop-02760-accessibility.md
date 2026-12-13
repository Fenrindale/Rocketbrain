# Desktop 0.276.0 Appearance & Behavior › Accessibility

두 모드 설정 창의 Appearance 다음에 원본의 Accessibility 페이지를 넣었다.

Code OSS에 같은 설정이 있는 줄은 실제로 동작한다.
- Zoom은 `window.zoomLevel`을 바꾼다.
- Support screen readers는 `editor.accessibilitySupport`를 바꾼다.
- Code OSS에도 있는 소리 줄은 그 신호의 소리 설정을 바꾼다.
- Preview Sound는 그 줄의 Code OSS 소리를 들려준다.

나머지 줄은 원본에 기록된 값을 보이고 비활성이다.

## 원본 기록

- `orig-idea/settings-accessibility-0274.png`, `.json`
  - 페이지는 x 265에서 시작하고 폭은 611px다.
  - 0.274.0 때 페이지 전체를 스크롤 끝까지 기록했다.
- `orig-dg/settings-accessibility-0274.png`, `.json`
  - 페이지는 x 251에서 시작하고 폭은 625px다.
- `orig-dg/accessibility-combos-0276.json`
  - 관찰 도구의 `/combo`로 두 선택 칸의 목록을 열지 않고 읽었다.
  - Zoom은 70%, 80%, 90%, 100%, 110%, 125%, 150%, 175%, 200%이고 100%가 골라져 있다.
  - Announcement mode는 두 항목이고 첫 항목이 골라져 있다. 이 칸은 비활성이다.
- 배치
  - Vision, Screen Reader Mode, Sound Signals 세 묶음이 있고 각 묶음 제목 오른쪽으로 선이 페이지 끝까지 간다.
  - Sound Signals에는 Events, Code highlighting, Diff view, Editor gutter, Editor code folding 묶음 상자가 있고, 그 사이에 Status bar progress가 혼자 있다.
  - 묶음 상자 아래의 각 줄은 24px 안쪽에 있다.
  - 각 소리 줄 오른쪽 x 234(페이지 기준)에 28×28 Preview Sound 단추가 있다.
  - IntelliJ IDEA에만 Events 아래 Build finished가 있다. 그래서 DataGrip에서는 Breakpoint hit 아래 줄이 모두 29px 위에 있다.
- 원본의 처음 값
  - 상자는 모두 비어 있다. Announce notifications with screen reader만 체크되어 있고 비활성이다.

## 바꾼 것

- 트리
  - 두 모드 모두 Appearance와 Menus and Toolbars 사이에 Accessibility가 생겼다. 순서는 원래 기록해 둔 트리 순서를 따른다.
- 공통 행 그리기 (`rocketbrainDatabaseMiscPages.ts`)
  - 선택 칸이 설정과 이어질 수 있다. 원본 목록을 보이고, 지금 값이 목록에 없으면 숫자 순서의 제자리에 끼워 보인다. 고르면 Apply 때 쓸 값으로 올린다.
  - 묶음 상자가 생겼다.
    - 속한 상자가 모두 체크되면 체크, 일부만 체크되면 섞임으로 보인다.
    - 누르면 속한 상자를 모두 켜거나 모두 끈다.
    - Rocketbrain에 동작이 없는 줄은 세지 않는다.
  - 상자가 객체 설정의 한 속성(소리 신호의 `sound`)과 이어질 수 있다. 한 값('on')일 때만 체크된다.
  - 체크를 풀면 저장된 값이 그 값이 아니었을 때는 저장된 값으로 돌아간다. 그래서 두 번 누르면 Apply할 것이 남지 않는다.
  - 아이콘 단추에 동작을 줄 수 있다. 동작이 없는 단추는 그대로 비활성이다.
  - 동작 없는 링크 글자를 원본 자리에 그린다. 눌러도 아무 일도 없다.
- Accessibility 페이지 (`rocketbrainSystemSettingsPages.ts`의 `accessibilityRows`)
  - Zoom
    - Code OSS의 확대 단계(1.2배씩)를 퍼센트로 바꿔 보인다.
    - 고른 퍼센트를 `window.zoomLevel` 값으로 바꿔 Apply 때 쓴다.
    - 오른쪽 설명은 Rocketbrain의 실제 단축키(Alt+Shift+=, Alt+Shift+Minus, Alt+Shift+0)를 우리 말로 쓴다.
  - Support screen readers
    - 체크하면 `editor.accessibilitySupport`가 'on'이 된다.
    - 풀면 저장된 값으로 돌아간다. 저장된 값이 'on'이었으면 'auto'가 된다.
    - Code OSS는 이 설정을 바로 적용한다. 그래서 오른쪽 글은 원본의 재시작 안내 대신 "Applies at once"다.
  - 소리 줄
    - Code OSS의 신호와 이렇게 잇는다.
      - Breakpoint hit: `onDebugBreak`
      - Status bar progress: `progress` (Code OSS의 진행 표시줄 소리)
      - Error on current line: `lineHasError`
      - Error under caret: `positionHasError`
      - Warning on current line: `lineHasWarning`
      - Warning under caret: `positionHasWarning`
      - Diff view의 Line added: `diffLineInserted`
      - Diff view의 Line removed above: `diffLineDeleted`
      - Diff view의 Line changed: `diffLineModified`
      - Breakpoint on current line: `lineHasBreakpoint`
      - Folded code on current line: `lineHasFoldedArea`
    - 체크는 그 신호의 소리를 'on'(항상 들림)으로 둔다.
    - 풀면 저장된 값으로 돌아간다. 저장된 값이 'on'이었으면 'off'가 된다.
    - 안내 방송 설정은 건드리지 않는다.
    - Build finished, Test results, Conflict, Editor gutter의 Line added·removed above·changed, Folded code under caret은 Code OSS에 대응하는 신호가 없어 비활성이다.
  - Preview Sound
    - Code OSS의 신호 소리 서비스로 그 줄의 소리 파일을 들려준다. 신호가 켜져 있는지와 상관없다.
    - 볼륨은 Code OSS의 신호 볼륨 설정을 따른다.
    - 대응하는 신호가 없는 줄의 단추는 비활성이다.
  - 비활성으로 남긴 줄
    - Use contrast scrollbars, Adjust colors for red-green vision deficiency와 How it works, Announce notifications with screen reader, Announcement mode.
    - 설명 글은 모두 우리 말로 새로 썼다.
- 설정 창 (`rocketbrainTitlebar.ts`)
  - 소리 서비스(`IAccessibilitySignalService`)를 받아 Preview Sound에 쓴다.
  - 컴파일된 번들 경로(`patch-workbench.cjs`)에도 같은 서비스를 넘긴다.
- 카탈로그
  - Accessibility 페이지 항목을 더했다. 검색으로 Zoom:, Support screen readers, 각 소리 이름을 찾으면 이 페이지가 나온다.

## 시험

- `test/desktop-workbench-accessibility-page.test.js` (6개)
  - 두 모드의 줄 자리와 DataGrip의 29px 차이
  - Zoom의 퍼센트와 단계 변환
  - Zoom 목록과 목록 밖 값(120%)의 자리, Apply 때 쓰는 값
  - Support screen readers의 켜기, 두 번 눌러 되돌리기, 저장된 'off'로 돌아가기
  - 묶음 상자의 섞임 표시와 한꺼번에 켜기, 동작 없는 줄을 세지 않는 것
  - Preview Sound가 들려주는 파일, 비활성 줄
- `test/settings-editor-general-layout.test.js`의 "Appearance & Behavior > Accessibility places its rows where the originals do"
  - 두 모드에서 원본 기록과 1.5px 안이다.
- 트리 순서 시험 두 개에 Accessibility를 더했다.

## 설치본 결과

CI 49132313691에서 만든 설치 파일(SHA-256 `d42345cf07b003a7d86e71bb1fc9cdfc17b44e3d3ce8e3849b339d5cec88b562`, 제품 0.276.0, 확장 0.305.135)을 격리 폴더에 설치해 확인했다.

- 자리
  - IntelliJ IDEA 모드: 51개 값이 모두 원본 기록과 1.5px 안이다. 컨트롤 47개 중 29개가 켜져 있고 잘린 글자는 없다.
  - DataGrip 모드: 50개 값이 모두 1.5px 안이다. 컨트롤 45개 중 29개가 켜져 있다.
- Zoom
  - 칸을 눌러 아래 화살표와 Enter로 110%를 고르고 Apply를 누르자 `window.zoomLevel`이 0.5228이 되고 창이 110%(devicePixelRatio 1.1)로 커졌다.
  - 다시 100%를 골라 Apply하자 0으로 돌아왔다.
- Support screen readers
  - 체크하고 Apply하자 `editor.accessibilitySupport`가 "on", 풀고 Apply하자 "auto"가 되었다.
- 묶음 상자
  - Code highlighting을 누르자 속한 네 줄이 모두 체크되고, Apply하자 네 신호의 소리가 "on"으로 저장되었다.
  - Error on current line만 풀자 묶음이 섞임으로 보였고, 묶음을 두 번 눌러 모두 켰다 끈 뒤 Apply하자 네 신호가 "off"로 저장되었다.
  - DataGrip 모드에서 Breakpoint hit를 켜고 Apply, 풀고 Apply하자 `onDebugBreak`가 "on"에서 "off"로 바뀌었다.
- Preview Sound
  - 페이지의 `Audio` 생성을 기록해 두고 눌렀다. Breakpoint hit는 `break.mp3`, Folded code on current line은 `foldedAreas.mp3`, DataGrip 모드의 Warning under caret은 `warning.mp3`를 재생했다.
  - Build finished 단추는 비활성이고 눌러도 아무것도 재생하지 않았다.

## 남은 차이

- 원본 Zoom 칸은 직접 입력할 수 있다. Rocketbrain은 목록에서만 고른다.
- 원본은 Support screen readers를 켜면 Announce notifications와 Announcement mode가 켜진다. Rocketbrain에는 그 동작이 없어 둘 다 비활성으로 남는다.
- Code OSS의 'auto' 소리(화면 읽기 모드일 때만 들림)는 상자에서 빈 칸으로 보인다.
