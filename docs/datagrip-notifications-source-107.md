# DataGrip Notifications 소스 범위

2026-12-05. 기준은 [DataGrip 2026.3 Notifications](https://www.jetbrains.com/help/datagrip/2026.3/notifications.html) 사용자 문서의 `View > Tool Windows > Notifications`와 `Settings > Appearance & Behavior > Notifications`다. 원본 또는 Rocketbrain 설치본에 입력을 보내지 않았으므로 동일 화면 수락은 **미검증**이다.

| 사용자 입력 | Rocketbrain 소스 결과 | 남은 원본 대조 |
| --- | --- | --- |
| Database 모드의 하단 Notifications 버튼 또는 `View > Tool Windows > Notifications` | Code OSS 패널 컨테이너에 전용 Notifications Webview를 연다. 현재 세션의 네이티브 알림 모델에서 메시지를 읽어 Timeline에 표시한다. | 원본 도구창의 정확한 버튼 위치, 읽음 표시, 상태 표시줄 메시지 진입, 도킹·닫기·재열기 흐름. |
| Timeline 행 `Clear`, 상단 `Clear All` | 네이티브 모델의 해당 항목 또는 전체 항목을 닫는다. 목록은 보이는 동안 갱신되고 Webview 로딩 뒤 최신 스냅샷을 다시 받는다. | 원본 행 메뉴와 Suggestions 영역, 프로젝트 재열기 때의 보존·제거 규칙. |
| `Settings > Appearance & Behavior > Notifications` | `Display balloon notifications`와 `Notification location`을 초안으로 편집하고 Apply 또는 OK에서 저장한다. Cancel은 저장하지 않는다. 위치는 Code OSS의 `workbench.notifications.position` 설정에 연결하고 풍선 표시 여부는 Database 모드의 토스트 표시를 제어한다. | 이벤트 그룹별 Popup type·Show in tool window·Play sound, 숨긴 Suggestions 복원, 원본 위치별 풍선 모양. |

알림 기록은 별도 파일에 저장하지 않는다. 이 구현은 DataGrip 알림 화면의 **부분 범위**다. 네이티브 모델에 기록된 알림만 표시하며, 원본의 이벤트 그룹 설정·Suggestions 조작·읽지 않음 표시를 완료로 표시하지 않는다.

소스 검증: `node scripts/build.js`, `node --test test/datagrip-notifications.test.js` **2/2**, `node --test test/desktop-workbench.test.js` **299/299** 및 `node scripts/publication-audit.js` 실패 0. 설치본 UI 검증은 잠금 해제 알림 뒤 진행해야 한다.
