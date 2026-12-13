# Desktop 0.261.0 Editor › Live Templates

두 모드 설정 창에 원본의 Editor › Live Templates 페이지를 넣었다. IntelliJ IDEA 모드에서는 Rocketbrain이 기본으로 주는 Java 라이브 템플릿 다섯 개(`fori`, `iter`, `main`, `serr`, `sout`)를 이 페이지에서 하나씩 끌 수 있다.

## 원본 기록

- IntelliJ IDEA: `orig-idea/settings-live-templates-0261.png`, `.json`(아무것도 고르지 않음).
  - 모든 줄: `-allrows-0261.txt`. 언어 묶음 15개, 템플릿 1,113개.
  - Java 안 묶음 두 개의 줄: `-nested-0261.txt`. 각 묶음에 `main`, `maina`, `psvm`, `psvma`가 있다.
  - Java `sout`를 고른 상태: `-sout-0261.png`, `.json`.
  - Groovy `fori`를 고른 상태: `-groovy-0261.png`, `.json`.
  - Java 묶음 줄을 고른 상태: `-group-0261.png`, `.json`.
- DataGrip: `orig-dg/settings-live-templates-0261.png`, `.json`.
  - 모든 줄: `-allrows-0261.txt`. 언어 묶음 5개(SQL, HTML/XML, xsl, Zen HTML, Zen XSL), 템플릿 300개.
  - SQL `col`을 고른 상태: `-col-0261.png`, `.json`.
- 위에서부터 By default expand with 콤보(Tab), 추가·삭제·복제·기본 템플릿 복원 도구막대, 처음에 접힌 언어 묶음 트리가 있다. 그 아래 7px 분할선이 있다.
- 분할선 아래는 템플릿을 골랐을 때와 아닐 때가 다르다.
  - 고르면 Abbreviation과 Description 칸이 나온다. 그 아래 왼쪽에 Template text 편집기, 적용 위치 문장과 Change 링크가 있다.
  - 같은 줄 오른쪽에는 Edit Variables… 단추와 Options(Expand with 콤보, 상자들)가 있다.
  - 묶음 줄을 고르거나 아무것도 고르지 않으면 가운데에 안내 문장만 있다.
- Options 상자 수는 템플릿마다 다르다. Java는 셋(Reformat according to style, Use static import if possible, Shorten FQ names), Groovy는 둘, DataGrip SQL은 하나다.
- 분할선 아래 높이는 Options가 필요한 만큼이다. 상자 하나마다 목록이 25px 줄어든다.
  - IntelliJ IDEA 목록 아래 끝: 처음 379, `sout` 354, Groovy 379, 묶음 줄 354(앞서 고른 템플릿 높이 유지).
  - DataGrip 목록 아래 끝: 404.
- 자리(제목 띠 아래 기준).
  - By default expand with 65.5, 목록 위 85, 첫 묶음 127.
  - `sout`를 골랐을 때: Abbreviation 352, Template text 이름 385.5, 편집기 398–535, Edit Variables… 394, Options 제목 435.5, Expand with 469, 상자 498.5·523.5·548.5, 적용 위치 551.5, Change 572.5.
  - 가로: 이름과 편집기는 목록 왼쪽에서 4px, Abbreviation 칸은 83px 안쪽이다. Edit Variables…와 Options는 목록 오른쪽 끝에서 227px 안쪽에 223px 폭이다.

## 바꾼 것

- 트리에서 두 모드 모두 Editor › File Encodings 다음에 있다.
- 트리 줄은 원본의 묶음과 약어를 그대로 두고, 원본의 설명과 템플릿 본문은 옮기지 않았다.
  - 원본 템플릿 줄을 고르면 Abbreviation만 보이고 Description과 Template text는 비어 있다.
  - Rocketbrain 템플릿 다섯 개는 Rocketbrain 설명과 Rocketbrain 본문을 `$이름$`, `$END$` 꼴로 보인다. 적용 위치 문장도 Rocketbrain 문장이다.
- IntelliJ IDEA 모드 Java 묶음의 `fori`, `iter`, `main`, `serr`, `sout` 상자만 바꿀 수 있다. Space나 상자 클릭으로 끄고 Apply하면 새 설정 `rocketbrain.java.liveTemplatesDisabled`에 들어간다.
  - 끈 템플릿은 Java 편집기 완성 목록에 나오지 않는다.
  - `rocketbrain.java.liveTemplates`로 같은 이름을 직접 정의했다면 그 템플릿은 그대로 나온다.
- 나머지 줄, 묶음 상자, 도구막대, By default expand with, Edit Variables…, Options, Change는 동작이 없어 기록된 표시로 비활성이다.
- Java 안 두 묶음은 오른쪽 화살표로 열리고, 안의 줄은 기록된 표시다.
- 분할선 아래 높이는 고른 템플릿의 Options 상자 수를 따른다. Java 묶음은 IntelliJ IDEA `sout`처럼 상자 셋을 보인다.
  - 다른 IntelliJ IDEA 묶음은 기록한 Groovy처럼 둘을 보인다.
  - DataGrip 묶음은 기록한 SQL처럼 하나를 보인다.
- 페이지는 새 모듈 `desktop/workbench/rocketbrainLiveTemplatesPage.ts`에 있다.
- `rocketbrainTitlebar.ts`가 공개 검사의 파일 크기 한도(1152 KiB)를 넘지 않게, Run/Debug Configurations 대화상자를 새 모듈 `desktop/workbench/rocketbrainRunConfigurations.ts`로 옮겼다. 동작은 그대로다.

## 시험

- `test/desktop-workbench-live-templates.test.js`
  - 두 모드의 묶음, 처음 접힌 트리, 비활성 도구막대와 안내 문장을 본다.
  - 모든 묶음을 열었을 때의 줄 수(1,113개, Java 안 묶음의 여덟 줄 포함)와 바꿀 수 있는 다섯 줄을 본다.
  - `sout`를 고르면 Rocketbrain 설명·본문과 상자 셋이 나온다. 원본 줄 `C`는 이름만 보인다.
  - Space로 끄고 Apply하면 설정에 `["sout"]`이 들어간다. Java 안 묶음은 열리고 닫힌다. 꺼진 설정을 읽으면 상자가 꺼져 있다.
  - DataGrip SQL `col`은 상자 하나다.
  - 끈 기본 템플릿은 완성 후보에서 빠지고, 같은 이름의 사용자 템플릿은 남는다.
- `test/settings-editor-general-layout.test.js`
  - IntelliJ IDEA의 처음 상태, `sout`, Groovy `fori`, DataGrip의 처음 상태와 `col`을 잰다.
  - 목록, 분할선 아래, 이름과 칸, 편집기, Edit Variables…, Options, 상자, Change 자리가 원본과 1.5px 안이다.
- `test/desktop-settings-catalog.test.js`, `test/desktop-workbench-settings-marks.test.js`: 두 모드 트리에서 File Encodings 다음에 새 페이지가 있다.
- 오프라인 시험 전체: 4,980개 중 4,640개 통과, 338개 건너뜀, 2개 실패. 실패 둘은 전부터 있던 Project Space 관찰 시험이다.

## 설치본 결과

CI 실행 49077777487(커밋 d7d2dfa7)의 산출물을 `_local/candidates-261/qa-install-02610`에 설치했다(설치 파일 SHA-256 de9766f5…0f7d, 제품 0.261.0, 확장 0.305.120). 프로필 s112에 시험용 Java 엔진 경로만 넣고 `fixtures/postfix-0258`을 열어 확인했다.

- IntelliJ IDEA 모드 처음 상태: By default expand with 64.9, 목록 85–339, 첫 묶음 127, 안내 문장 469.9. 도구막대 네 단추는 비활성이다.
- Java 묶음을 열고 `sout`를 골랐다. 목록 아래 끝 314, Abbreviation 352, Template text 385.5, 편집기 398–535, Edit Variables… 394, Options 435, Expand with 469, 상자 498.5·523.5·548.5, 적용 위치 551.5, Change 572.5였다. 바꿀 수 있는 줄은 `fori`, `iter`, `main`, `serr`, `sout` 다섯이었다.
- Space로 `sout`를 끄고 Apply하니 사용자 설정에 `"rocketbrain.java.liveTemplatesDisabled": ["sout"]`가 들어갔다.
- `Postfix.java` 빈 줄에서 `sout` 뒤 Ctrl+Space 목록은 Java 엔진의 `sout`, `soutm`, `sysout`뿐이었고 Rocketbrain 후보는 없었다. 같은 자리에서 `serr`는 엔진 후보와 함께 Rocketbrain 후보가 나왔다.
- Groovy `fori`: 목록 아래 끝 339, Abbreviation 376.4, Template text 410.5, Options 459.9, 상자 523.5·548.5, Change 572.5.
- Java 안 묶음 `Instance 'main' methods for implicitly declared classes`는 오른쪽 화살표로 열리고 `main`, `maina`, `psvm`, `psvma`가 비활성으로 보였다.
- DataGrip 모드로 바꾸었다. 처음 상태는 목록 85–364, 첫 묶음 127, 안내 문장 482.4였다. SQL `col`은 Abbreviation 402, Template text 435.5, 편집기 448–535, Options 485, Expand with 519, 상자 하나 548.5, Change 572.5였다.
- 확인한 뒤 설치본(pid 72592)을 닫았다.

## 남은 차이

- 원본 템플릿 줄은 설명과 본문을 보이지 않는다. 원본 목록의 줄 옆 설명도 없다.
- 도구막대, By default expand with, Edit Variables…, Options, Change는 동작이 없다. Rocketbrain 라이브 템플릿은 완성 목록에서 고르는 방식이라 펼치는 키가 따로 없다.
- Options 상자 수는 기록한 묶음(Java, Groovy, SQL)을 다른 묶음에도 적용했다. 다른 묶음은 관찰하지 않았다.
- Rocketbrain 기본 템플릿 `tryc`는 원본 Java 묶음에 같은 약어가 없어 페이지에 없다. 늘 켜져 있다.
- `rocketbrain.java.liveTemplates`로 만든 사용자 템플릿은 페이지에 나오지 않는다.
