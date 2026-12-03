# Repair IDE 소스 경로 (0.56)

IntelliJ IDEA 2026.3 공식 [Repair IDE](https://www.jetbrains.com/help/idea/2026.3/repair-ide.html)는 File > Cache Recovery에서 현재 프로젝트 파일 목록 갱신을 시작하고, 알림에서 완료 또는 다음 복구 단계를 고르게 한다. [Invalidate Caches](https://www.jetbrains.com/help/idea/2026.3/invalidate-caches.html)는 별도 File 메뉴의 전체 프로젝트 캐시 작업이며, Just restart는 캐시를 지우지 않는다. Rocketbrain은 이 두 흐름을 별도 메뉴와 명령으로 연결한다. 원본 앱에서 이 화면을 직접 입력해 본 기록은 아직 없다.

| 입력·단계 | 0.56 소스의 실제 동작 | 남은 차이 |
| --- | --- | --- |
| File > Cache Recovery > Repair IDE, Find Action | Java 프로젝트의 파일 트리와 Java 프로젝트 모델을 갱신하고 다음 단계 알림을 연다. | 파일 시스템 캐시 자체를 무효화하지 않는다. |
| Project 파일의 Repair IDE on File | 선택 파일이 로컬 작업공간에 속하는지 확인하고 프로젝트 복구로 전환할지 묻는다. | 파일별 캐시 복구는 미구현이다. |
| Everything Works Now·닫기 | 다음 단계를 실행하지 않고 종료한다. | 알림의 배치·입력은 설치본 대조가 필요하다. |
| Rescan Project Indexes | 기존 `workspaceIndex.review` 결과를 모달로 보여 주고 확인 뒤 현재 Java 작업공간에 새 JDT LS 인덱스 세대를 적용한다. 이전 세대는 보존한다. | 원본의 미분석 파일만 재검사하는 단계보다 범위가 넓다. |
| Re-sync Project | 선택한 Maven·Gradle·Eclipse 모델을 명시적으로 다시 가져온다. | 프로젝트 창을 재개방하는 동작은 없다. |
| Drop Shared Indexes·모든 프로젝트 인덱스 삭제 | 더보기에서 미지원 범위로 표시한다. | 실행 명령은 없다. |
| File > Invalidate Caches | 중앙 대화창에서 캐시 옵션과 Cancel·Just Restart·현재 Java 인덱스 재구축 후 재시작을 표시한다. | Local History·VCS Log·내장 브라우저 캐시 선택과 전체 캐시 삭제는 비활성화했다. |

인덱스 재구축은 기존 검토·취소·오류 검사를 사용한다. 선택하지 않은 단계는 수행하지 않고, 실패 시 Retry 또는 Close를 고를 수 있다. `Just Restart`는 캐시를 변경하지 않고 창을 다시 연다. 현재 Java 인덱스 재구축 후 재시작은 전체 프로젝트의 캐시 무효화를 뜻하지 않는다.

`node --test test/cache-recovery-vscode.test.js test/p0-source-round9-050.test.js`, `node scripts/build.js`, `node scripts/p0-source-round9-050.mjs --check`, `node scripts/check-p0-source-gap-audit.mjs`로 소스 경로와 원장을 검사했다. Windows 잠금 해제 알림 전에는 원본 IntelliJ나 Rocketbrain 설치본에 입력하지 않았다. 따라서 P0-SCREEN-040은 **부분 소스 경로**, 동일 조건 설치본 관문 **0/7**이며 전체 화면 관문도 **0/315**다.
