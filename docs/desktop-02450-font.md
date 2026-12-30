# Desktop 0.245.0 Editor › Font

설정 창에 원본 DataGrip과 IntelliJ IDEA의 Editor › Font 페이지를 옮겼다. 0.244.0까지 Rocketbrain이 만든 Editor › General 페이지에 있던 글꼴 크기는 이제 원본처럼 이 페이지에 있다.

## 원본 기록

DataGrip 2026.3과 IntelliJ IDEA 2026.3을 숨은 데스크톱에서 관찰 에이전트로 보았다. 설정 창은 Escape로 닫았고 Apply나 OK는 누르지 않았다. 목록은 열어 보기만 하고 Escape로 닫았다.

- 관찰 에이전트가 체크 상자와 라디오 단추의 켜짐, 콤보 상자에 보이는 값을 함께 적고, 설정 페이지를 스크롤할 수 있게 고쳤다(`observer/rb-observe-0245.jar`).
- 페이지 왼쪽에 양식이, 오른쪽에 제목 아래부터 단추 위까지 미리보기가 있다(`orig-dg/settings-editor-font-0245.png`, `orig-idea/settings-editor-font-0245.png`). 두 제품이 같고 IntelliJ IDEA는 트리가 넓어 6px 오른쪽이다.
- 양식은 위에서부터 Font 목록(JetBrains Mono), Size(13.0)와 Line height(1.2)가 한 줄, 꺼진 Enable ligatures와 물음표 도움말, "See line height and ligatures also in Reader mode" 안내 글(Reader mode는 링크), 접힌 Typography Settings다.
- Font 목록은 "Monospaced" 묶음과 "Proportional" 묶음으로 나뉘고 각 이름이 그 글꼴로 그려진다. 제품에 든 글꼴과 Java 논리 글꼴(Dialog, DialogInput, Monospaced)도 들어 있다(`settings-editor-font-popup-list-0245.png`, `font-popup-*-0245.png`, `settings-editor-font-combos-0245.json`).
- Typography Settings를 펴면 Main weight(Regular), Bold weight(Bold, "Recommended" 표시)와 "Used for the bold settings in color scheme", Fallback font(<None>)와 두 줄로 꺾인 "Used for symbols not supported by the main font", Character variants 아래 글꼴의 Stylistic Set, Slashed Zero, Case Sensitive Forms, Character Variant 체크 상자들이 있다(`settings-editor-font-typography-0245.png`). Main weight 목록은 글꼴이 가진 굵기 여덟 개다(`settings-editor-font-weight-list-0245.png`). Fallback font 목록은 맨 위 <None> 다음에 Font 목록과 같은 묶음이다(`settings-editor-font-fallback-list-0245.png`).
- 미리보기는 글을 넣어 볼 수 있는 편집기다. 소개 글 몇 줄(일부 굵게), Default와 Bold 아래 알파벳·숫자·기호 줄, 합자 예시 줄이 있고 빈칸은 점으로 보인다. 아래에 "Enter any text to preview"가 있다.
- Font 라벨에서 목록 33px, Line height 라벨 93px, 그 칸 162px, 행 사이 세로 간격, Typography Settings 아래 행 위치는 컴포넌트 좌표와 화면 픽셀로 쟀다.

## 0.244.0까지

Editor › Font 페이지가 없었다. Rocketbrain이 만든 Editor › General 페이지에 Font size 칸이 있었다. Java 파일은 Rocketbrain 기본값으로 줄 높이가 22px로 고정돼 있었다.

## 바꾼 것

- 두 모드 설정 창의 트리에서 Editor 아래 원본 순서 자리에 Font가 있다. 페이지는 위에 적은 원본 양식과 미리보기를 같은 자리에 둔다.
- Font 목록은 설치된 글꼴을 Monospaced와 Proportional 묶음으로 보이고 각 이름을 그 글꼴로 그린다. 고른 글꼴은 `editor.fontFamily`의 첫 글꼴이 된다.
- Size는 `editor.fontSize`, Line height는 `editor.lineHeight`다. Line height는 원본처럼 글꼴 크기의 배수로 보이고 저장한다. Rocketbrain 편집기 기본값(0)은 1.35배라 1.35로 보인다. 원본 범위를 벗어난 값(크기 6~100, 줄 높이 0.6~3 밖)은 표시만 하고 저장하지 않는다.
- Java 파일만 22px로 두던 기본값을 없앴다. Line height가 원본처럼 모든 편집기에 같이 적용된다.
- Enable ligatures는 `editor.fontLigatures`다.
- Typography Settings의 Main weight는 `editor.fontWeight`이며 목록은 고른 글꼴 파일이 가진 굵기다. Fallback font는 `editor.fontFamily`의 둘째 글꼴이고 <None>은 그 글꼴을 뺀다. Character variants는 고른 글꼴 파일의 OpenType 기능 목록에서 원본이 보이는 네 종류(Stylistic Set, Slashed Zero, Case Sensitive Forms, Character Variant)를 원본 순서로 보이고, 켠 것은 합자 선택과 함께 `editor.fontLigatures`의 글꼴 기능 문자열로 저장한다.
- 고친 값은 Apply로 저장되고 Revert changes와 트리의 변경 표시가 다른 페이지와 같이 동작한다. 미리보기는 저장 전 값을 바로 따른다.
- 미리보기 글은 Rocketbrain이 쓴 문장과 알파벳·숫자·기호·합자 예시 줄이다. 처음 글의 빈칸은 점으로 보인다.
- 설정 이름으로 설정을 열면 그 칸에 포커스가 가고, `editor.fontWeight`이면 Typography Settings를 펴고 연다.
- Editor › General에서 Font size 칸을 뺐다.
- 코드는 `desktop/workbench/rocketbrainFontPage.ts`에 있다. 설치된 글꼴은 Code OSS가 작업대 화면에 허용하는 로컬 글꼴 목록 기능으로 읽는다.

## 시험

- `test/desktop-workbench-font.test.js`: 제목, 기본값(Consolas, 14.0, 1.35, 합자 꺼짐), 안내 글과 꺼진 Reader mode, 접힌 Typography Settings, 미리보기 글꼴과 굵은 줄, 트리 위치, 각 칸의 저장과 Apply, 범위 밖 값, Main weight와 Fallback font와 꺼진 Bold weight, 글꼴 기능 문자열 유지, 설정 이름으로 열 때의 포커스, General에서 빠진 Font size를 본다.
- `test/settings-page-title-layout.test.js`: 실제 브라우저에서 Font 라벨 기준 목록, Line height, 체크 상자, Typography Settings와 그 아래 열두 행의 위치, 미리보기 위치를 원본 픽셀과 비교한다.
- `test/desktop-settings-catalog.test.js`, `test/desktop-extension-profile.test.js`: 트리 순서와 Java 줄 높이 기본값.

## 남은 차이

- Font 목록에는 설치된 글꼴과, [0.544.0](desktop-05440-bundled-lombok-font.md)부터 함께 든 JetBrains Mono가 있다. 원본이 가진 Fira Code, Source Code Pro 같은 다른 제품 글꼴과 Java 논리 글꼴은 없다.
- 편집기 기본값은 0.543.0까지 Consolas, 14, 1.35배였다. 0.544.0부터 원본과 같은 JetBrains Mono, 13.0, 1.2다. Line height도 그때부터 글꼴이 스스로 갖는 줄 높이의 배수다.
- Bold weight는 Rocketbrain에 따로 정할 설정이 없어 Bold로 꺼져 있다.
- Reader mode 링크는 Rocketbrain에 Reader Mode 페이지가 없어 꺼져 있다.
- 미리보기는 처음 글의 빈칸만 점으로 보이고, 새로 넣은 글의 빈칸은 점 없이 보인다.
- 물음표 도움말 글은 Rocketbrain의 문장이다.

## 설치본 결과

CI 실행 48998032525의 산출물(SHA-256 5560b990…e396)을 받아 격리 폴더에 설치했다. 설치 파일 SHA-256은 2a12c137ad7d0442215d7d390042bd1042c060a700f440336b8197b1abf2b4ec이다. 설치본을 숨은 데스크톱에서 CDP로 조작했다.

- Database 모드 설정 창 트리에서 Editor 아래 General 다음에 Font가 있고, 누르면 페이지가 열렸다. Font 라벨 기준 목록 33px, Line height 라벨 93px, 그 칸 162px, 행 가운데 40, 83, 119, 195px로 브라우저 시험과 같았다.
- Font 목록은 설치된 글꼴을 Monospaced 21개, Proportional 192개로 나눠 보였고 각 이름이 그 글꼴로 지정됐다. 목록을 열고 Cascadia Mono를 고르자 미리보기 글꼴이 바뀌고 트리에 변경 표시가 나왔다.
- Size 13, Line height 1.2, Enable ligatures를 고치자 미리보기가 13px, 줄 높이 16px, 합자 켜짐으로 바뀌었다. Apply로 `editor.fontSize: 13`, `editor.lineHeight: 1.2`, `editor.fontLigatures: true`가 저장됐고 SQL·JSON 편집기와 Java 편집기 모두 13px, 줄 높이 16px로 그려졌다. 0.244.0까지 Java 편집기는 22px였다.
- Typography Settings를 펴자 Cascadia Mono의 굵기 ExtraLight, Light, Regular, SemiBold, Bold와 Stylistic Set 2, 19, 20, Slashed Zero, Case Sensitive Forms가 보였다. SemiBold와 Slashed Zero를 고르고 Apply하자 `editor.fontWeight: "600"`과 `editor.fontLigatures: "'calt', 'liga', 'zero'"`가 저장됐고 편집기가 굵기 600과 그 글꼴 기능으로 그려졌다.
- 찾은 차이:
  - 목록을 키보드로 훑으며 고를 때 중간에 Courier New를 지나면, 마지막 글꼴을 고른 뒤 `editor.fontFamily`에서 Courier New가 빠졌다(`'Cascadia Mono', monospace`). 다음 버전에서 첫 글꼴만 바꾸도록 고친다.
  - Typography Settings를 펴면 왼쪽 양식이 스크롤되는데 스크롤 막대가 두껍고 밝다. 원본은 얇고 흐리다. 미리보기 가로 스크롤 막대 양 끝에 원본에 없는 화살표가 있다. 다음 버전에서 고친다.
