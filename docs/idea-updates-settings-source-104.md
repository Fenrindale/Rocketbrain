# 업데이트 설정 소스 연결

2026-12-05. [IntelliJ IDEA 2026.3 공식 업데이트 설명](https://www.jetbrains.com/help/idea/2026.3/update.html)은 Windows에서 `Settings > Appearance & Behavior > System Settings > Updates` 진입, 자동 IDE 업데이트 확인, 채널 선택, 즉시 확인, 업데이트 알림의 연기를 설명한다. 여기에는 원본 설치본 직접 조작 결과가 포함되지 않는다.

Rocketbrain Desktop 설정 트리의 같은 위치에 자동 확인과 채널 선택, `Check for Updates` 버튼을 연결했다. 채널은 현재 설치본 기본값·Stable·Development 중에서 선택하고, `Apply` 또는 `OK`로 저장한다. `Cancel`은 미적용 변경을 버린다. 자동 확인을 끄면 백그라운드 확인 타이머를 두지 않으며 수동 확인은 계속 동작한다. 채널 변경 중 끝난 이전 확인은 새 채널의 제안으로 표시하지 않는다. 업데이트 알림의 `Remind Me Tomorrow`는 설치 파일을 다운로드하지 않고 다음 자동 확인을 하루 뒤로 미룬다.

설치본의 동일 입력 검증은 남아 있다. IntelliJ의 정확한 필드 순서·팝업 위치·재시작 흐름은 원본 직접 관찰 전이다. 플러그인 자동 업데이트, 무시 목록, What's New와 JDK 업데이트 제어는 이 경로에 구현하지 않았으며 해당 원본 조작 결과도 관찰하지 않았다. `P0-SCREEN-042`는 부분 상태를 유지한다.
