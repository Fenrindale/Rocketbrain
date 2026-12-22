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

## 설치본 결과

설치본 확인 전.
