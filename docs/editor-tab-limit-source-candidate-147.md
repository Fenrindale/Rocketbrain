# Editor Tabs 탭 수 제한 소스 후보

2026-12-06. Windows 잠금 중이라 IntelliJ IDEA·DataGrip 원본 설치본에는 입력하지 않았다. [IntelliJ IDEA 공식 Editor Tabs 설정](https://www.jetbrains.com/help/idea/settings-editor-tabs.html), [DataGrip 공식 Editor Tabs 설정](https://www.jetbrains.com/help/datagrip/settings-editor-tabs.html), [코드 편집기 설명](https://www.jetbrains.com/help/idea/using-code-editor.html)을 기준으로 고정 Code OSS 1.143.1 소스를 다시 조사했다.

Code OSS에는 이미 편집기 코어의 `workbench.editor.limit.*`와 `EditorsObserver`가 있다. 이 후보는 그 실제 제한을 기본 10개·그룹별 적용으로 활성화하고, `Editor | General | Editor Tabs`에 `Tab limit`과 초과 시 동작 선택을 연결한다. 사용자/현재 프로젝트 설정 범위를 선택해 Apply하며 현재 프로젝트의 재정의가 있으면 표시한다. Apply 중에는 제한을 잠시 끈 채 값을 저장하고 마지막에 다시 켠다. Cancel은 저장하지 않으며 저장 실패 시 앞선 값을 되돌린다. 제한을 1로 설정하면 탭을 숨기고, 다시 늘리면 저장된 Top/Bottom 배치를 복원한다.

**Close unchanged**는 열림 순서를 추적해 초과 시 가장 먼저 열린 수정되지 않은 탭을 닫는다. 수정 중·Code OSS sticky 탭과 방금 연 탭은 후보에서 제외한다. 닫을 수 있는 탭이 없으면 제한을 넘겨도 안전하게 유지한다. Code OSS `isPinned`는 미리보기 탭이 아닌 일반 탭까지 포함하므로 원본의 명시적 Pin Tab과 동일하게 취급하지 않는다. 탭 메뉴의 Pin/Unpin은 별도 sticky 상태를 사용한다. 열림 순서는 기존 편집기 상태 저장에 기록해 재시작 후에도 사용한다. 과거 상태에 순서 기록이 없으면 첫 세션에는 저장된 MRU의 역순을 대용으로 사용한다. 그 결과 실제 열림 순서와 다를 수 있다.

공식 도움말의 **Close unused**는 수정 빈도가 낮은 내용을 고르는 동작이다. Code OSS의 최근 사용 순서와 동등하다고 확인되지 않아 설정에는 위치만 표시하고 선택은 비활성화했다. 원본 앱과 동일 입력으로 열림·수정·활성 순서 및 여러 그룹·SQL 콘솔의 결과를 대조해야 활성화할 수 있다. Java/DB 모드의 별도 탭 제한도 원본에서 확인되지 않았다.

헤드리스 검증은 코어 후보 선정·보호·상태 복원, Settings 적용·취소·오류 복구, 고정 번들 변환·문법 검사로 제한된다. 원본/설치본 같은 입력의 수락 건수는 **0**이며 배포 승인 근거가 아니다.
