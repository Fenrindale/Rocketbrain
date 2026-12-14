# Desktop 0.286.0 Project hidden tabs

0.285.0 설치본에서 찾은 차이 셋을 고쳤다. Group Tabs를 끈 Project 머리글이 원본처럼 들어가는 탭만 보이고 나머지는 Show Hidden Tabs로 고르며, 빈 보기 안내가 보기 가운데에 글자 링크와 함께 있고, TODO의 스크래치 경로가 대문자 드라이브로 시작한다.

## 원본 기록

- `orig-idea/project-group-tabs-off-0285.png`: Project 머리글 Options(⋮) › Group Tabs를 끄자 Project, Packages, Project Files 탭(61, 73, 88px)만 보였다. 나머지 다섯 탭은 그려지지 않는다. 머리글 단추 묶음 맨 앞(New File or Directory… 앞)에 Show Hidden Tabs 단추(⌄, 26×24)가 생긴다.
- `orig-idea/project-hidden-tabs-popup-0285.png`: Show Hidden Tabs는 단추 아래에 숨은 탭만 담은 목록(Production, Tests, Markdown, Open Files, Scratches and Consoles)을 연다. 체크 표시가 없고 첫 줄이 골라져 있다. 목록 폭은 이름에 맞춘다(159px).
- `orig-idea/project-hidden-tab-chosen-0285.png`: 목록에서 Scratches and Consoles를 고르자 머리글에 Open Files와 Scratches and Consoles 탭이 보였다. 골라진 탭이 보이는 탭들의 끝이 된다. 다시 연 목록은 Project, Packages, Project Files, Production, Tests, Markdown(97px 폭)이었다.
- 목록에서 Project를 고르자 처음처럼 Project, Packages, Project Files가 보였다. 그 뒤 Group Tabs를 다시 켜서 원본을 되돌렸다.
- `orig-idea/project-view-tests-0284.png`: 빈 보기 안내는 보기 가운데에 있고, 23px 아래 줄에 글자 링크가 있다.

## 바꾼 것

- Project 머리글(Group Tabs 끔)
  - 탭이 다 들어가지 않으면 들어가는 탭만 보인다. 골라진 탭이 보이는 탭들 뒤에 있으면 그 탭이 끝이 되고, 앞에 있으면 처음이 된다.
  - 탭 바로 뒤, 머리글 단추 앞에 Show Hidden Tabs 단추(⌄, 26×24)가 생긴다. 누르면 숨은 탭만 체크 없이 담은 목록이 열리고, 고르면 그 보기로 바뀐다.
  - 도구 창 폭이 바뀌면 다시 맞춘다. 탭이 다 들어가면 단추가 없다.
- 빈 보기 안내: 안내와 링크를 한 줄에 적어 Code OSS가 단추가 아닌 글자 링크로 그리게 하고, 둘을 보기 가운데에 두며 링크를 23px 아래 줄에 둔다.
- TODO: 열린 파일의 전체 경로를 적을 때 드라이브 글자를 대문자로 쓴다. Code OSS는 소문자로 준다.

## 시험

- `test/desktop-project-view-tabs.test.js`(새 시험): Group Tabs를 끄고 원본의 탭 폭을 주면 Project, Packages, Project Files만 보이고, Show Hidden Tabs가 나머지 다섯을 체크 없이 연다. Scratches and Consoles를 고르면 Open Files와 함께 보이고, 다시 연 목록이 앞의 여섯을 담으며, Project를 고르면 처음으로 돌아간다. 폭이 넉넉하면 여덟 탭이 다 보이고 단추가 없다.
- `test/desktop-project-view-layout.test.js`(새 시험): 브라우저에서 Code OSS의 환영 보기 규칙 위에 Rocketbrain 스타일을 얹어, 안내와 링크가 가운데에 있고 링크가 23px 아래 줄의 블록인 것, Show Hidden Tabs가 26×24로 머리글 단추에 붙는 것을 잰다.
- `test/datagrip-todo-vscode.test.js`: 소문자 드라이브의 스크래치가 대문자 드라이브로 적힌다.
- `test/project-window.test.js`: package.json의 링크 명령이 그대로 Project로 돌아간다.

## 설치본 결과

CI 실행 49185071870이 만든 설치 파일(SHA-256 `978bf60d6ef8afd4b82e24d6831fa1e701119717dcb41a6a545c285c4e50a18c`)을 따로 떨어진 폴더에 설치했다. 제품 0.286.0, 확장 0.305.145, Code OSS 1.143.1이다. Java 모드에서 `project-0285` 폴더를 열고 확인했다.

- Project 머리글(도구 창 폭 437px)
  - Group Tabs를 끄자 Project, Packages, Project Files 탭(59, 71, 86px)만 보이고 Show Hidden Tabs 단추(26×24)가 머리글 단추 바로 앞에 놓였다.
  - 단추를 누르자 Production, Tests, Markdown, Open Files, Scratches and Consoles가 체크 없이 열리고 첫 줄에 초점이 있었다.
  - 숨은 Open Files를 고르자 Tests, Markdown, Open Files 탭이 보였다. 골라진 탭이 끝에 있다. Scratches and Consoles가 골라진 채로 Group Tabs를 끄면 그 탭 하나만 들어갔다.
  - 도구 창을 넓히자 일곱 탭, 더 넓히자 여덟 탭이 다 보이고 단추가 없어졌다. 좁히자 Project와 Packages만 남았다.
  - Group Tabs를 다시 켜자 보기 이름 하나와 목록 단추로 돌아왔다.
- 빈 보기 안내: 편집기를 모두 닫은 Open Files 보기에서 안내가 보기 가운데에 놓이고(가운데선 차이 1px), 링크가 단추가 아닌 글자로 23px 아래 줄에 보였다. 링크를 누르자 Project 보기로 바뀌었다.
- TODO: 스크래치를 연 채 Scope Based 목록을 읽자 uncommitted 줄의 경로가 `D:\`로 시작했다.

## 남은 차이

- Show Hidden Tabs 단추의 ⌄ 글자가 원본보다 작고 낮게 그려진다.
- 골라진 탭은 밑줄과 굵은 글자로 표시한다. 원본은 둥근 상자로 표시한다.
- Production과 Tests는 Java 모듈의 소스 루트만 본다. 원본은 리소스 루트와 생성된 소스 루트도 모듈 설정대로 나눈다.
- Scratches and Consoles 보기는 비어 있는 스크래치 종류도 보인다.
- IntelliJ IDEA의 TODO Scope Based ... 단추는 따로 된 Scopes 창이 아니라 설정 창의 Scopes 페이지를 연다.
- IntelliJ IDEA 모드에는 File Colors와 Notifications 페이지가 아직 없다.
