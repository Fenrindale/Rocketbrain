# Desktop 0.432.0: DataGrip 모드의 Cyclic Expand Word

DataGrip 모드의 편집기에서도 Alt+/가 캐럿 앞 글자로 시작하는 낱말을 같은 파일과 열린 다른 편집기에서 찾아 차례로 채운다. Alt+Shift+/는 반대 차례다. 전에는 IntelliJ IDEA 모드에서만 이 키가 동작했다.

## 원본에서 본 것

- DataGrip 2026.3 키맵 기록에 HippieCompletion(Cyclic Expand Word, Alt+/)과 HippieBackwardCompletion(Cyclic Expand Word (Backward), Alt+Shift+/)이 등록되어 있다.
- 2026-12-20 격리 프로젝트 grid-observe의 console_17 [second.sqlite] 끝에 "la"를 치고 Alt+/를 누르자 같은 콘솔의 낱말 "label"로 바뀌었다. 글자를 지워 콘솔을 원래대로 돌렸다. 문장은 실행하지 않았다.

## 바뀐 것

- desktop/keyboard-defaults.cjs: Alt+/와 Alt+Shift+/가 IntelliJ IDEA 모드와 DataGrip 모드의 쓰기 가능한 편집기에서 Cyclic Expand Word와 그 반대 차례를 부른다. 명령은 IntelliJ IDEA 모드에서 쓰던 것 그대로다.

## 원본과 다른 점과 내가 정한 것

- 원본 DataGrip에서는 Alt+/만 눌러 보았다. Alt+Shift+/는 같은 동작의 반대 차례라 함께 켰다.
- 키맵 기록에서 DataGrip 모드에 아직 없는 Alt+Q(Context Info)와 Ctrl+Alt+.(Custom Folding…)는 SQL 편집기에서의 원본 동작을 보지 못해 켜지 않았다. Alt+Q는 캐럿이 하위 쿼리 안에 있어도 짧은 파일에서는 아무것도 보이지 않았다.

## 시험

- test/datagrip-expand-word-key.test.js: 두 키가 두 모드의 쓰기 가능한 편집기에서 그 명령에 닿는 것.
- test/desktop-menu-commands.test.js(전과 같음): 낱말을 찾는 차례와 되돌아오는 것.

## 설치본 결과

설치본 확인 전.
