# IntelliJ P0 작업 흐름의 7개 수용 기준

공식 2026.3 도움말 본문에서 최우선 신규 후보 14개를 선별하고 기존 GitHub Enterprise·View 하위 흐름 2개를 함께 정리했다. 각 흐름의 진입점, 활성 조건, 팝업, 입력·취소, 오류, 성공, 재시작 결과는 [기계 판독 원장](idea-p0-acceptance-20261202.json)의 `acceptance`에 있다. 공식 문서의 설명과 원본 설치본에서 직접 본 화면, Rocketbrain 소스의 정적 경로를 각각 다른 필드에 기록했다.

**원본 제품에서 전체 흐름을 끝까지 검증한 항목 0개, Rocketbrain 설치본과 동등성이 확인된 항목 0개**다. 원본에서 정적 버튼이나 Clone 대화창 일부를 본 기록을 기능 완료로 세지 않는다. `미확인`은 문서만으로 결과를 단정할 수 없어 설치본 입력이 필요한 지점이다.

| 요구 ID | 작업 흐름 | 첫 공식 근거 | 이번 원본 직접 관찰 | 다음 설치본 입력 |
| --- | --- | --- | --- | --- |
| `IDEA-OFFICIAL-GAP-001` | Java 테스트 클래스와 메서드 생성 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/create-tests.html.md) | 0 | Create Test 생성·취소 |
| `IDEA-OFFICIAL-GAP-002` | 파일·폴더·클립보드의 명시적 비교 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/comparing-files-and-folders.html.md) | 0 | 파일·폴더 Diff |
| `IDEA-OFFICIAL-GAP-003` | 프로젝트별 단계적 IDE 복구와 캐시 재색인 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/repair-ide.html.md) | 0 | Repair IDE 단계 |
| `IDEA-OFFICIAL-GAP-020` | Services 도구창에서 실행 구성·DB 세션 통합 관리 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/using-services-tool-window.html.md) | 0 | Services Add service |
| `IDEA-OFFICIAL-GAP-024` | 기존 로컬 프로젝트의 폴더·pom.xml·Gradle 모델 선택 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/import-project-or-module-wizard.html.md) | entryPoint static-screen-only | Open과 모델 선택 |
| `IDEA-OFFICIAL-GAP-025` | 기존 소스에서 프로젝트 생성 및 외부 모델 가져오기 마법사 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/import-project-or-module-wizard.html.md) | 0 | Existing Sources 마법사 |
| `IDEA-OFFICIAL-GAP-031` | 일반 Git URL·GitHub·GitLab 계정에서 저장소 복제 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/set-up-a-git-repository.html.md) | entryPoint observed, enabledConditions partial-observed, dialogOrPopup observed, inputAndCancel partial-observed | Clone 네 탭과 결과 |
| `IDEA-OFFICIAL-GAP-032` | 가져오기 이후 신뢰·창·JDK·분석 준비 상태 전환 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/project-security.html.md) | dialogOrPopup static-screen-only | Trust·Safe Mode·분석 |
| `IDEA-OFFICIAL-GAP-033` | 일반 Java·Kotlin 신규 프로젝트 생성 마법사 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/new-project-wizard.html.md) | entryPoint static-screen-only | New Project 마법사 |
| `IDEA-OFFICIAL-GAP-059` | 애플리케이션 업데이트 확인·적용 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/update.html.md) | 0 | 업데이트 확인·적용 |
| `IDEA-OFFICIAL-GAP-088` | 프로젝트별 VCS 활성화와 루트 매핑 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/enabling-version-control.html.md) | 0 | VCS 루트 매핑 |
| `IDEA-OFFICIAL-GAP-101` | Run Anything 팝업과 명령 라우팅 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/running-anything.html.md) | 0 | Ctrl 두 번 팝업 |
| `IDEA-OFFICIAL-GAP-119` | 최근 프로젝트·창 수명주기 관리 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/open-close-and-move-projects.html.md) | entryPoint static-screen-only | 최근 프로젝트·창 선택 |
| `IDEA-OFFICIAL-GAP-130` | 열린 파일의 외부 변경과 미저장 편집 충돌 해결 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/file-cache-conflict.html.md) | 0 | 외부 변경 충돌 |
| `IDEA-GAP-GHE-IMPORT-001` | GitHub Enterprise 계정 복제 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/set-up-a-git-repository.html.md) | entryPoint observed, enabledConditions partial-observed, dialogOrPopup observed, inputAndCancel partial-observed | Enterprise 인증·복제 |
| `IDEA-001` | View·Appearance·도구창 배치 | [공식 도움말](https://www.jetbrains.com/help/idea/2026.3/manipulating-the-tool-windows.html.md) | 0 | View 상태·재시작 |

## 검증 순서

1. 원본 설치본에서 같은 프로젝트·설정 조건으로 진입 위치와 활성 상태를 고정하고 팝업, 취소, 오류, 성공, 재시작을 기록한다.
2. Rocketbrain 설치본에서 같은 입력을 재생해 위치·구성·상태·결과를 대조한다. 소스 경로만 확인된 항목은 이 단계 전까지 미완료다.
3. GitHub Enterprise 시험에는 권한 있는 격리 저장소를 쓰고 서버 주소·토큰·회사 소스·원시 로그를 공개 원장에 넣지 않는다.

특히 [가져오기 정적 경로](idea-import-route-audit-20261202.md)는 Home Clone의 범용 Quick Pick과 로컬 Import의 창 전환 뒤 중단을 보여 주지만 사용자가 보고한 Enterprise 실패 원인은 아직 확인하지 못했다. [View 경로 대조](view-customization-route-audit-20261202.md)도 명령 존재 여부만으로 배치 상태·재시작 결과를 입증하지 않는다.
