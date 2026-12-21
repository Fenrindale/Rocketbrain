# Desktop 0.449.0: 오른쪽의 Documentation 도구 창

Documentation 도구 창이 원본처럼 오른쪽에 열린다. Java 모드와 DataGrip 모드 둘 다 그렇다. Java 모드에서는 도구 창 버튼도 오른쪽 막대로 옮겼다.

전에는 아래 패널에 열렸다. 0.446.0 설치본에서는 아래 패널이 아주 낮게 열려서, 경계를 끌어 올려야 내용이 보였다.

## 원본에서 본 것

- DataGrip 2026.3: 데이터 표에서 칸을 고르고 Ctrl+Q를 두 번 누르자 Documentation 도구 창이 오른쪽에 열렸다 (docs/desktop-04460-grid-value-documentation.md).
- IntelliJ IDEA 2026.3: ps-observe의 Dates.java에서 필드 이름에 캐럿을 두고 Ctrl+Q를 두 번 누르자, 값 창이 닫히고 Documentation 도구 창이 오른쪽에 열렸다. 오른쪽 위에는 Endpoints 도구 창이 이미 떠 있었고, Documentation은 그 아래 반쪽에 열렸다. 도구 창 버튼은 오른쪽 막대의 구분선 아래, Coverage 다음에 생겼다. 탭 이름은 `* first`였다. 포커스는 편집기에 남았다.
- 확인한 뒤 오른쪽 막대의 Documentation 버튼으로 도구 창을 닫고 캐럿을 원래 자리에 돌려놓았다.

## 바뀐 것

- desktop/workbench/rocketbrainTitlebar.ts: 모드를 바꾸며 도구 창을 배치할 때 두 모드의 Documentation 도구 창을 오른쪽 자리(보조 사이드바)로 옮긴다. Java 모드의 Documentation 버튼은 아래 막대에서 빼서 오른쪽 막대의 Coverage 다음에 둔다. 전처럼 한 번 연 뒤에야 버튼이 보인다.
- desktop/workbench/rocketbrainHomeRecentIcons.ts: 프로젝트 아이콘으로 고른 SVG 파일을 검사하는 코드를 rocketbrainTitlebar.ts에서 이쪽으로 옮겼다. 동작은 같다. rocketbrainTitlebar.ts가 공개 검사의 크기 한도에 거의 닿아서 자리를 만들었다.

## 원본과 다른 점과 내가 정한 것

- 원본은 오른쪽 위에 다른 도구 창이 떠 있으면 Documentation을 그 아래 반쪽에 연다. 우리 오른쪽 자리는 한 번에 도구 창 하나만 보여서, Documentation이 열리면 그 자리의 다른 도구 창(Files, Endpoints 같은 것)은 가려진다.
- 원본 IntelliJ의 오른쪽 막대는 Notifications, Endpoints, 구분선, Coverage, Documentation 순이었다. 우리 오른쪽 막대는 그 사이에 Hierarchy, Evaluate JSONPath, Module Dependencies가 있을 수 있고 구분선이 없다. 순서는 지금까지의 우리 순서를 따르고, Documentation만 Coverage 다음에 넣었다.
- DataGrip 모드의 Documentation 버튼 자리는 바꾸지 않았다.

## 시험

- test/desktop-workbench.test.js: DataGrip 모드로 바꾸면 Documentation 도구 창이 오른쪽 자리에 있고, 버튼을 두 번 누르면 오른쪽 자리가 닫히는 것. Java 모드의 Documentation 버튼이 오른쪽 막대에 있는 것.

## 설치본 결과

설치본 확인 전.
