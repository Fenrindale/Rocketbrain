# P0 소스 판정 재감사: 메뉴·Run·Enterprise·PostgreSQL

2026-12-04. [현재 P0 소스 원장](p0-source-gap-audit-20261202.json)의 46개 화면을 최근 0.71.0 소스 후보와 대조했다. 이 감사는 소스 경로에 한정하며 원본과 Rocketbrain 설치본의 같은 입력 수락을 추가하지 않는다. 재감사 전후 소스 판정은 **제한적 경로 13개·부분 경로 33개·미평가 0개**, 설치본 수락은 화면 **0/322**·DB 공급자 연결 **0/357**이다.

| 변경된 소스 | 관련 선택 화면·별도 계약 | 판정 유지 이유 |
| --- | --- | --- |
| [Main Menu 검색·등록 범주·내장 아이콘](main-menu-customization-074-source.md) | `P0-SCREEN-006` Settings의 일부와 별도 [Menus and Toolbars/View Mode 계약](p0-viewmode-toolbar-contract-071.md) | `P0-SCREEN-006`은 이미 `present-bounded`다. 전체 설정 범주와 플러그인 갤러리·설치본 재시작 결과는 새 메뉴 동작으로 채워지지 않는다. 사용자 PNG/SVG Browse와 전체 JetBrains 동작 트리도 남아 있다. |
| [Run 분리 창의 실시간 상태·Stop/Rerun](run-view-mode-detached-074-source.md) | 별도 [Run View Mode 계약](p0-viewmode-toolbar-contract-071.md); 선택 화면 `P0-SCREEN-002`는 실행 **구성**, `P0-SCREEN-013`은 **디버그** 화면 | Run 도구창의 보기 방식은 이번 선택 P0 화면에 독립 항목이 없다. `P0-SCREEN-002`의 구성별 필드와 `P0-SCREEN-013`의 메모리·인라인 값·디버그 창 제약을 해소하지 않으므로 두 판정을 유지한다. |
| [Enterprise SSO 목록·복제 오류 안내](enterprise-sso-import-075-source.md) | `P0-SCREEN-029` IntelliJ Clone, `P0-SCREEN-034` DataGrip Clone·Attach·VCS | 합성 API/Git 오류의 한 분기를 더 정확히 표시한다. 실제 Enterprise 인증·복제, 원본 팝업·신뢰·프로젝트 모델, DataGrip Files·매핑 결과는 같은 조건으로 대조하지 못했다. 두 화면은 `partial`이다. |
| [PostgreSQL SecretStorage 실서버 검증](postgresql-password-074-live.md) | `P0-SCREEN-030` Data Sources and Drivers | 한 공급자의 Test·Forever 저장·재연결·Never 삭제만 실서버에서 확인했다. 중앙 경로는 8종으로 제한되고 42종에는 공급자별 경로가 없다. 원본·설치본 화면 입력은 없으므로 `partial`이다. |

화면별 이전 판정을 지우거나 `present-bounded`로 승격하지 않았다. `P0-SCREEN-029/034`의 이전 `largestGap`에 있는 “Enterprise error recovery unpaired”는 SSO의 소스 안내와 모순되지 않는다. 안내 화면을 실제 계정·설치본·원본에서 누른 결과는 아직 없다. `P0-SCREEN-030`의 공급자 목록은 [현재 공급자 소스 원장](datagrip-provider-source-matrix-063.json)을 기준으로 읽었다. 다음 판정 변화는 원장에 적힌 주요 화면과 결과를 소스에서 채우고 독립 시험으로 확인할 때만 기록한다.
