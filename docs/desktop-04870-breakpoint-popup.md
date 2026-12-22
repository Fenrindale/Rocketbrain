# Desktop 0.487.0: 중단점 팝업

중단점을 오른쪽 클릭하거나 그 줄에서 Ctrl+Shift+F8을 누르면, IntelliJ IDEA처럼 중단점 아이콘 아래에 작은 창이 열린다. 여기서 켜고 끄기, 멈출지, 조건, 기록할 것을 바꾼다. 앞서는 Code OSS의 메뉴와 편집 칸이 나왔다.

## 원본에서 본 것

IntelliJ IDEA 2026.3, 2026-12-23, ps-observe의 Dates.java 12행에 중단점을 두었다가 지웠다.

- 오른쪽 클릭과 Ctrl+Shift+F8이 같은 창을 연다. 아이콘 아래에 화살표가 붙고, 폭은 426이다. 제목 Line breakpoint, Enabled, Suspend: All/Thread, Condition:, 왼쪽 아래 More (Ctrl+Shift+F8), 오른쪽 아래 Done이 있고, 초점은 Condition에 있다.
- Suspend를 끄면 All과 Thread가 흐려지고 Log: "Breakpoint hit" message, Stack trace, Evaluate and log:, Remove once hit이 아래로 나온다. Suspend를 다시 켜도 남는다. 아이콘은 노란색이 된다.
- 바꾼 것은 바로 적용된다. Condition에서 Enter를 누르면 Done과 같고 커서가 편집기로 돌아온다. Escape나 바깥을 누르면 닫힌다.
- More나 Ctrl+Shift+F8을 한 번 더 누르면 Breakpoints 창이 열린다.
- 조건이 있는 중단점도 클릭하면 묻지 않고 지워진다. 같은 줄에 다시 두면 제목 옆에 Restore previous breakpoint가 나온다.

## 바뀐 것

- desktop/workbench/rocketbrainDebugDialogs.ts `showDebugPointPopup`: 창과 그 규칙. 저장은 Breakpoints 창과 같은 길을 쓴다.
- desktop/workbench/rocketbrainDebugConnect.ts: 여백의 중단점 오른쪽 클릭, Ctrl+Shift+F8, 조건이 있는 중단점을 클릭해 지우기, 지운 중단점 기억하기(앱을 켜 둔 동안).
- desktop/workbench/rocketbrainWorkbench.css: 모양.

## 정한 것

- 디버거는 기록을 남긴 중단점에서 멈추지 않는다. 그래서 Suspend를 끄면 "Breakpoint hit" message가 켜지고, 기록할 것이 없으면 Suspend가 켜진다. Breakpoints 창과 같다.
- All과 Thread는 고를 수 없다. 늘 모든 스레드가 멈춘다. Stack trace도 표시만 한다.
- Restore previous breakpoint는 조건, 횟수, 기록할 것을 되돌린다.

## 남은 것

- 조건이 있는 중단점과 멈추지 않는 중단점의 아이콘은 Code OSS의 것이다.
- Oracle 디버거의 중단점은 앞의 방법 그대로다.

## 설치본 결과

설치본 확인 전.
