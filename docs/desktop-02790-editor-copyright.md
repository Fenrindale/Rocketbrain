# Desktop 0.279.0 Editor › Emmet, Copyright, Copyright › Formatting, Duplicates

설정 창의 Editor 아래에 원본의 네 페이지를 원본 순서대로 넣었다.
- IntelliJ IDEA 모드: Copyright와 그 아래 Formatting, Emmet
- DataGrip 모드: Duplicates

Emmet의 확장 키 칸은 실제 Code OSS 설정에 이어진다. 나머지 세 페이지의 기능은 Rocketbrain에 없어서, 줄은 원본의 처음 값을 보이고 비활성이다.

## 원본 기록

- `orig-idea/settings-{emmet,copyright,copyright-formatting,copyright-profiles}-0278.png`, `.json`
  - 페이지는 x 265에서 시작하고 폭은 611px다.
- `orig-dg/settings-duplicates-0278.png`, `.json`
  - 이 기록 때 페이지는 x 259에서 시작하고 폭은 617px다.
- `orig-idea/{emmet,copyright}-combos-0278.json`
  - 관찰 도구의 `/combo`로 목록을 열지 않고 읽었다.
  - Emmet의 Expand abbreviation with 칸은 Space, Tab, Enter, Custom… 네 항목이고 Tab이 골라져 있다.
  - Copyright의 Default project copyright: 칸은 No copyright 한 항목이다.
- 배치
  - Emmet: 이름과 103px 칸 한 줄.
  - Copyright
    - 위에 Default project copyright: 칸(463px)이 있다.
    - 그 아래 Add·Remove·Up·Down 도구 줄과 Scope·Copyright 두 열의 표가 있고, 비어 있으면 가운데에 Nothing to show가 나온다.
    - 표 아래에 범위 설정으로 가는 링크 한 줄이 있다.
  - Copyright › Formatting
    - 왼쪽에 Comment Type 묶음(라디오 둘과 그 사이의 Prefix each line 상자)과 Relative Location 묶음(라디오 둘)이 있다.
    - 오른쪽 Borders 묶음에 Separator before·after 상자와 각 Length: 칸(80), Separator: 칸, Box, Add blank line before·after 상자가 있다.
    - 아래에 고정폭 글꼴의 미리보기가 페이지 끝까지 있다.
  - Duplicates
    - 왼쪽에 XML, HTML, XHTML 세 줄의 언어 목록(129×540)이 도구 줄 없이 있고, 첫 줄이 골라져 있다.
    - 오른쪽에 Detect duplicates with different: 아래 상자 셋이 있고 모두 비활성이다.

## 바꾼 것

- Emmet
  - Expand abbreviation with 칸은 Code OSS의 `emmet.triggerExpansionOnTab`을 읽고 쓴다.
  - Tab은 이 설정을 켠다. Tab으로 약어를 펼친다.
  - Enter는 이 설정을 끈다. 약어는 완성 목록에 나오고 Enter로 고르면 펼쳐진다.
  - Space와 Custom…은 목록에 보이지만 Code OSS에 해당 기능이 없어서 고를 수 없다.
  - 원본의 처음 값이 Tab이므로, Rocketbrain의 기본값도 `emmet.triggerExpansionOnTab: true`로 바꿨다(`desktop/extension-profile.cjs`).
- Copyright, Copyright › Formatting, Duplicates
  - 원본의 처음 값을 보이고 모든 칸과 도구가 비활성이다.
  - Formatting의 미리보기는 Rocketbrain이 쓴 문장이다. 원본의 예시 문장은 쓰지 않았다.
  - Copyright는 원본처럼 트리에서 현재 프로젝트에만 적용되는 표시를 단다.
- 공통 줄 부품
  - 고정폭 글자를 테두리 안에 보이는 `code` 줄을 더했다.
  - 목록은 도구가 없으면 도구 줄을 그리지 않는다. 한 칸짜리 줄은 한 열로 그린다. 첫 줄 위 여백과 골라진 줄을 줄마다 정할 수 있다.
  - 칸 목록에서 고를 수 없는 항목을 정할 수 있다.
  - 이름은 칸 앞 1px까지 쓸 수 있다. 전에는 3px 앞에서 잘렸다.
- 글꼴 차이
  - Rocketbrain의 글꼴로 Expand abbreviation with는 145px라 원본보다 9px 넓다. 그래서 Emmet의 칸은 원본보다 9px 오른쪽에서 시작한다.
  - Formatting의 Length:와 Separator: 이름은 원본처럼 칸 3px 앞에서 끝나도록 몇 px 왼쪽에서 시작한다.

## 시험

- `test/desktop-workbench-editor-pages.test.js`
  - Emmet 칸의 항목과 고를 수 없는 항목, Enter를 고르고 Apply하면 `emmet.triggerExpansionOnTab`에 false가 쓰이는 것, 설정이 false면 Enter로 보이는 것
  - Copyright의 열과 도구 아이콘, 빈 표 글자, Formatting의 처음 값과 모든 칸의 비활성, 미리보기 첫 줄, Duplicates에 도구 줄이 없고 XML이 골라진 것
- `test/settings-editor-general-layout.test.js`
  - 네 페이지의 줄 위치를 원본 기록과 1.5px 안에서 맞춘다. Emmet 칸의 x는 위의 글꼴 차이만큼 옮긴 값이다.
- 트리 순서 시험과 프로젝트 표시 시험에 네 페이지를 더했다.

## 남은 차이

- Copyright › Copyright Profiles(목록과 상세가 페이지 전체를 나누는 화면)와 Formatting 아래 언어별 페이지는 아직 없다.
- Emmet 아래 HTML, CSS, JSX 페이지는 아직 기록하지 않았다.
- 설치본에서 네 페이지의 위치와 Emmet 칸으로 Tab 확장이 바뀌는지 확인해야 한다.
