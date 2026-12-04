# DataGrip 결과 위치 전환의 도구창 초안 보호

2026-12-05. 기준 소스 `e7dfd6d6`. [DataGrip 2026.3 Output and Results](https://www.jetbrains.com/help/datagrip/2026.3/output-and-results.html)은 결과를 Editor, Services, Database Output에 둘 수 있고, 별도 Window 모드에서 결과창으로 초점을 옮기는 설정을 설명한다. [기존 결과 위치 기록](datagrip-in-editor-results-source-099.md)은 파일별 인라인 전환과 초안 보존을 소스 시험으로 확인했지만, 원본·설치본의 같은 화면 입력은 관찰하지 않았다. 이 작업도 Windows 잠금 해제 알림 전이라 Craft Anything CLI의 기존 기록만 참고하고 새 GUI 입력은 하지 않았다.

## 재현한 소스 결함

파일 A의 인라인 결과를 유지한 채 파일 B의 결과를 일반 도구창으로 돌리고 편집 초안을 만든다. 그 상태에서 파일 C의 In-Editor Results를 켜면 기존 보호 조건은 `inlineViews.size > 0`만 보고 도구창 초안 검사를 건너뛰었다. 활성 파일이 인라인 위치가 되면 Database Output 웹뷰는 로그 전용으로 바뀌어 파일 B의 도구창 초안이 가려졌다. 결과는 메모리에 남지만 사용자가 초안을 보면서 제출할 수 없는 상태다.

`src/results.js`는 이제 결과별 실제 소유 위치를 검사한다. 도구창이 보유한 실행 중 결과·편집 초안·검토 상태가 있으면, 다른 SQL 파일에서 인라인 결과를 켜는 동작을 거부하고 제출 또는 폐기를 요청한다. 과거 인라인 웹뷰가 남아 있더라도 현재 파일 설정이 도구창이면 그 결과를 도구창 소유로 취급한다.

실패를 먼저 확인한 회귀 시험은 이 세 파일 시나리오에서 전환을 거부하고 기존 설정을 유지하는지 검사한다. 수정 뒤 `test/results.test.js`와 `test/output-auto-open.test.js`가 **47/47** 통과했다. 확장 통합 빌드는 분리 worktree에 `mysql2` 의존성이 없어 완료하지 못했고, 소스 문법 검사는 별도로 실행했다. 이 결과는 실제 원본 DataGrip 또는 Rocketbrain 설치본의 화면·마우스 동작 검증이 아니다.

남은 범위: [Window 모드 결과창과 초점 이동](datagrip-output-window-focus-gap-100.md)은 현재 미구현이다. 보조 창 사이의 그리드 웹뷰를 초안 손실 없이 옮기는 경로와 원본 팝업 위치·포커스·설정 유지도 같은 fixture에서 관찰·구현해야 한다.
