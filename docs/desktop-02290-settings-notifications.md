# Desktop 0.229.0 Settings > Notifications 페이지와 종료 전 확인 기본값

0.229.0에서는 Database 모드 Settings > Appearance & Behavior > Notifications 페이지를 IntelliJ IDEA와 DataGrip 원본의 줄대로 바꿨다. 그리고 System Settings의 Confirm before exiting the IDE가 원본처럼 켜진 채 열리게 했다.

## 원본 기록

IntelliJ IDEA 2026.3과 DataGrip 2026.3의 Settings에서 Notifications를 열어 화면과 구성요소를 기록했다(`orig-dg/settings-notifications-0228.png`, `orig-idea/settings-notifications-0228.png`와 각 `.json`). 두 원본은 같다.

- Display balloon notifications(켬), Enable system notifications(켬).
- Notification location: 목록(Bottom Right, 기본값 표시).
- 그 아래 왼쪽에 알림 묶음 목록(ACP installed overlay, Agent Session Activity 등), 오른쪽에 고른 묶음의 Popup type: Balloon, Show in tool window(켬), Play sound(끔).
- 맨 아래 "Don't ask again notifications:"와 Remove 단추(비활성)가 붙은 빈 목록.

## 0.228.0까지

Rocketbrain의 Notifications에는 Display balloon notifications와 Notification location 두 줄만 있었다. 위치 목록 이름은 Bottom right처럼 소문자였다.

## 바꾼 것

- 원본 순서대로 Display balloon notifications, Enable system notifications, Notification location, 알림 묶음 목록과 그 옆 Popup type, Show in tool window, Play sound, Don't ask again notifications 목록을 보인다.
- 동작하는 줄은 Display balloon notifications(이전과 같은 설정)와 Notification location(Code OSS `workbench.notifications.position`)이다. 위치 이름은 Bottom Right, Bottom Left, Top Right다.
- Rocketbrain에는 운영체제 알림 설정과 알림 묶음이 없어, Enable system notifications와 묶음 목록, Popup type, Show in tool window, Play sound, Don't ask again 목록과 Remove 단추는 원본 값으로 비활성이다.
- 설정 페이지 렌더러에 목록 상자(이름, 단추 줄, 빈 목록)와 제목 없는 두 칸 묶음을 더했다.

## 종료 전 확인 기본값

0.226.0과 0.227.0 설치본에서 Confirm before exiting the IDE가 꺼져 있었다. 확장이 `window.confirmBeforeClose` 기본값을 정했지만, Code OSS는 확장이 application 범위 설정의 기본값을 바꾸는 것을 막는다(설치본 로그 "Cannot register configuration defaults for 'window.confirmBeforeClose'"). 이제 workbench가 다른 기본값(대화상자 모양, 트리 열기 방식 등)과 함께 `keyboardOnly`로 정한다. 키보드로 창을 닫을 때(Alt+F4) 묻고, Close All Projects가 다른 프로젝트 창을 닫을 때와 업데이트 재시작은 묻지 않는다.

## 시험

- `test/desktop-workbench-settings-form.test.js`: Notifications 줄 순서와 종류, Settings for 줄과 안내문 없음, 묶음 목록이 왼쪽 칸이고 옵션 세 줄이 오른쪽 칸, 비활성 줄의 원본 값, 위치 이름, Remove 비활성, Apply 때 쓰는 값.
- `test/desktop-workbench.test.js`: workbench 기본값에 `window.confirmBeforeClose: keyboardOnly`가 있다.
- `test/desktop-extension-profile.test.js`: 확장 기본값에는 `window.confirmBeforeClose`가 없다.

## 남은 차이

- 알림 묶음 목록이 비어 있다. Rocketbrain 알림은 묶음으로 나뉘지 않는다.
- Notification location 목록에 원본의 회색 "default" 표시가 없다. Bottom Right 외 원본 목록의 이름은 기록하지 않았다.
- Java 모드에는 Notifications 페이지가 없다.

## 설치본 결과

빌드 48943403995(커밋 e2dc4689)의 설치 파일을 격리 폴더에 깔아 확인했다. 설치 파일 SHA-256은 07401a89eba7f7a1e04305bd8a8305536d2bbcd65b7355c5ec05300f351f6f2f다.

- Java 모드 System Settings의 Confirm before exiting the IDE가 켜진 채 열린다. 확장 기본값 경고("Cannot register configuration defaults for 'window.confirmBeforeClose'")는 로그에 없다.
- Database 모드 Notifications는 Display balloon notifications, Enable system notifications(켬, 비활성), Notification location: Bottom Right, 왼쪽 빈 묶음 목록과 오른쪽 Popup type: Balloon, Show in tool window(켬), Play sound(끔), Don't ask again notifications 목록 순서다.
- Display balloon notifications를 끄고 Notification location을 키보드로 Top Right로 바꿔 Apply하자 settings.json에 `"rocketbrain.database.displayBalloonNotifications": false`, `"workbench.notifications.position": "top-right"`가 들어갔다.
