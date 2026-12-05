# DataGrip 도구창 바와 Database Explorer 옵션 소스 대조

2026-12-05. 기준 커밋 `5df142da`. 원본 설치본과 Rocketbrain에 새 입력을 보내지 않았다. Windows 잠금 해제 알림이 없으므로 기존 Craft Anything CLI 기록과 공개 문서, 현재 소스만 대조했다. 기존 Craft 기록에는 이 두 우클릭 메뉴의 원본 결과가 없다.

## 요구 경로와 소스

| 경로 | 공개 기준 | 현재 소스 |
| --- | --- | --- |
| `View > Tool Windows`와 헤더 바 | [DataGrip 도구창 도움말](https://www.jetbrains.com/help/datagrip/tool-windows.html)은 헤더 기본 버튼을 Database Explorer, Database Output, Files, Agent Sessions로 명시한다. More에서 미고정 도구창을 열거나 고정한다. | 네 기본 버튼, More, 고정·해제, 끌기 순서 변경, 모드·재시작 상태 저장이 이미 있다. |
| `View > Appearance > Tool Window Bars` / `Use Single Tool Window Bar` | 같은 도움말은 헤더 바와 측면 바의 전환을 설명한다. | 두 전환과 모드별 측면 바 상태가 소스에 있다. 측면 바를 숨긴 상태에서 Alt를 두 번 눌러 임시 표시하는 흐름은 아직 확인되지 않았다. |
| 도구창 바 우클릭 → `Show Tool Window Names` | 같은 도움말은 이름 표시 전환을 우클릭 메뉴에 둔다. | 헤더 바의 빈 영역 우클릭에 체크 메뉴를 추가했다. 네 기본 버튼의 이름 표시와 프로필 저장·복원을 소스 시험으로 확인했다. 측면 바의 같은 메뉴는 남아 있다. |
| Database Explorer 헤더 Options → `Show Toolbar` | [Database Explorer 도움말](https://www.jetbrains.com/help/datagrip/database-explorer.html)은 헤더 Options에서 도구줄을 표시하도록 설명한다. | 체크 메뉴로 Explorer 뷰의 액션 행을 숨기거나 복원한다. Options 버튼은 유지되고 선택은 프로필에 저장된다. 다른 뷰의 도구줄에는 적용하지 않는다. |

`node --test test/desktop-workbench.test.js` 전체 258개가 통과했다. 새 시험은 메뉴 체크 상태, 선택 저장·재시작 복원, Explorer 도구줄만 숨기고 Options는 유지하는 흐름을 검사한다. `node -e "require('./desktop/patch-workbench.cjs').compiledRegistration()"`와 `git diff --check`도 통과했다. 이 결과는 소스 동작이며 원본·Rocketbrain 설치본 UI 동등성의 증거가 아니다.

잠금 해제 뒤 같은 창 크기와 동일 DB fixture에서 원본 DataGrip의 바 우클릭, 이름 표시, Explorer Options의 Show Toolbar, Escape·바깥 클릭, 모드 전환·재시작을 Craft Anything CLI로 관찰한다. Rocketbrain 설치본에도 같은 입력을 보내 실제 위치, 라벨, 포커스, 결과를 쌍으로 기록해야 한다.
