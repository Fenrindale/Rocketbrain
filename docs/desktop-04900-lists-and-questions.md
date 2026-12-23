# Desktop 0.490.0: 목록 창과 입력 창

확장이 고를 것을 묻거나 글을 물을 때 IntelliJ IDEA처럼 창 한가운데에 목록이나 입력 창이 열린다. 앞서는 Code OSS의 입력 칸이 창 위쪽에 나왔다.

## 원본에서 본 것

IntelliJ IDEA 2026.3의 Quick Switch Scheme과 그 아래 Keymap 목록, DataGrip 2026.3의 콘솔 목록을 봤다(2026-12-22, 12-23). 모두 Escape로 닫았다.

- 제목이 가운데에 굵게 있고, 줄은 24px이다. 창 전체의 한가운데에 열린다.
- 묶음은 선으로 나뉘고, 묶음의 이름은 흐리게 나온다.
- 위아래 화살표와 Enter로 고르고, Escape나 바깥을 누르면 닫힌다.

## 바뀐 것

- desktop/workbench/rocketbrainAskWindows.ts: 목록, 여러 개를 고르는 창, 글을 묻는 창.
- src/ask-windows.js: 확장의 `showQuickPick`과 `showInputBox`가 이 창을 쓴다. 부르는 쪽은 그대로다(src/desktop-extension-profile.js).

## 정한 것

- 글자를 치면 맞는 줄만 남는다. 친 글자는 제목 아래에 보이고, Escape는 그것을 먼저 지운다. 원본의 두 목록은 번호가 있어서 줄을 골라 줄 뿐 좁히지 않았다.
- 여러 개를 고르는 창은 줄마다 체크 상자가 있고 OK로 끝낸다. 빈칸이 켜고 끄고, Ctrl+A가 모두 켜고 끈다.
- 글을 묻는 창은 치는 동안 확인하고, 틀린 것이 있으면 아래에 붉게 보이고 OK를 끈다.
- 창을 열 수 없으면 Code OSS의 칸이 대신 나온다.

## 남은 것

- 확장이 목록을 계속 바꾸는 4곳과 Code OSS가 스스로 여는 칸(언어 고르기, 인코딩 고르기 등)은 그대로다.

## 0.489.0 설치본에서 고친 것

- Ctrl+Space로 연 목록에 맞는 것이 없어지면 목록이 닫힌다. Code OSS는 멈춘 목록을 남겨 두어, Escape를 누르기 전에는 Ctrl+Space가 듣지 않았다(desktop/workbench/rocketbrainCompletionKeys.ts).
- MariaDB와 MySQL 콘솔의 `join` 뒤에서 목록이 비었다. 외래 키를 적는 모양이 달라 오류가 났다. 이제 양쪽 테이블의 외래 키를 모두 읽는다(src/db/sql-suggest.js).
- SQL에서도 이름 가운데에서는 후보가 하나여도 목록을 보인다.
- 테이블 줄의 오른쪽에 데이터 소스의 이름만 나온다. 앞서는 스키마도 붙었다.
- 소문자 `i`를 쳤을 때 라이브 템플릿 `I`가 `if`보다 앞에 나오지 않는다(src/live-templates/index.js).
- Java 엔진은 자기 버전마다 색인을 새로 만들고 앞의 것을 남겼다. 시험하던 PC에서는 한 프로젝트에 191개, 약 13GB가 쌓였다. 이제 2주 동안 쓰지 않은 색인은 엔진이 켜지고 1분 뒤에 지운다. 2주는 Rocketbrain이 정한 기간이다(src/java/runtime.js).

## 설치본 결과

설치본 확인 전.
