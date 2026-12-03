# 0.41 설정·View 소스 구현 범위

0.41 격리 worktree의 정적 소스 결과. 원본 IntelliJ IDEA/DataGrip 및 Rocketbrain 설치본을 직접 조작하지 않았다. 12월 3일 공식 설정 감사에서 추출한 226개 문서 표 행 전체를 구현했다는 뜻이 아니다.

| 원본 경로 | 연결한 화면 항목 | 실제 저장·효과 | 남은 범위 |
| --- | --- | --- | --- |
| Appearance & Behavior > Appearance | Compact mode, Show tool window bars | 기존 View 명령과 같은 Workbench 상태 변경. Apply 이후 로컬 프로필에 저장되어 재시작 시 복원. Cancel은 적용 전 초안을 버림. | 테마, OS 동기화, Main menu 세 배치, 폰트, 도구창 이름/크기/좌우 배치 등은 미연결. 도구창 바 설정은 현재 Java/Database 모드별 상태. |
| Editor > General > Appearance | Show line numbers(Absolute/Relative/Off), Show indent guides, Highlight occurrences of selected text | Code OSS 편집기 설정에 적용. User/Workspace 대상 선택, Apply/OK/Cancel과 재열기 시 값 복원. | Hybrid 줄 번호, 커서/메서드 구분선/공백 표시/의도 전구, CSS/PHP/Ruby 조건부 항목 미연결. |
| Editor > General > Editor Tabs | Show tabs in(한 줄/여러 줄), 한 줄 초과 시 스크롤/압축, 고정 탭 별도 줄, 파일 아이콘, 미리보기 탭 | Code OSS Workbench 설정에 적용. User/Workspace 대상 선택, Apply/OK/Cancel과 재열기 시 값 복원. | 탭 상하좌우 배치/숨김, 파일 확장자, 수정 별표, 탭 제한·닫기 정책, DB 개체 제목 미연결. |
| View > Appearance | Compact Mode·Tool Window Bars 기존 명령과 Appearance Settings 진입 | 메뉴 명령과 Settings가 같은 현재 상태를 읽고 변경함. | 모든 메뉴 상태 체크 표시와 원본의 다른 View 하위 항목은 추가 관찰 필요. |
| Keymap, Menus and Toolbars, Advanced Settings | 중앙 Settings 트리에 정확한 범주 진입과 현재 미지원 상태 표시 | 세 페이지의 Apply는 변경할 초안이 없으므로 비활성. | 키맵 스킴 편집, 메뉴 항목 편집, Advanced Settings의 160개 조건별 옵션은 미구현. |

Settings의 기존 Code Style 입력 세 항목은 `Editor > Code Style` 경로에서 `editor-tabs` ID와 분리했다. `Editor Tabs`는 `Editor > General > Editor Tabs`에 위치하며 하위 트리 들여쓰기를 갖는다. 원본 문서에서 플러그인·테마·데이터베이스 조건이 명시된 항목은 이번 10개 완료 항목에 포함하지 않았다.

## 근거와 검증 한계

- [IntelliJ Appearance](https://www.jetbrains.com/help/idea/2026.3/settings-appearance.html), [Editor Appearance](https://www.jetbrains.com/help/idea/2026.3/settings-editor-appearance.html), [Editor Tabs](https://www.jetbrains.com/help/idea/2026.3/settings-editor-tabs.html), [Settings Apply/Cancel](https://www.jetbrains.com/help/idea/2026.3/settings-preferences-dialog.html): 원본 요구사항과 위치.
- [Code OSS Custom Layout](https://code.visualstudio.com/docs/configure/custom-layout), [User Interface](https://code.visualstudio.com/docs/editing/getting-started/userinterface): 실제 편집기·탭 설정 키와 동작 근거.
- `test/desktop-workbench.test.js`: Settings 진입, 초안 Cancel, Apply·OK, View 명령과 상태 동기화, 프로필·설정 재열기, 미지원 페이지 표시를 모의 DOM과 구성 서비스로 검증한다.
- 원본 설치본과 Rocketbrain의 동일 조건 7관문 비교는 **0건**이다. 이후 Rocketbrain 0.41.0 격리 설치본에서 지정한 Settings·View 입력과 재시작은 [설치본 검사](settings-view-installed-qa-041.md)로 확인했다. 모의 DOM 테스트를 설치본 입력 결과로 대체하지 않는다.
