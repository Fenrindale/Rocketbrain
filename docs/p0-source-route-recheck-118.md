# 우선 화면 흐름 소스 재대조 (0.118)

2026-12-05. 기존 46개 P0 화면 계약 중 현재 사용자 흐름에 직접 닿는 다섯 경로를 요구사항·소스·시험으로 다시 확인했다. 이는 원본과 설치본에 같은 입력을 보낸 결과가 아니다.

| 요구사항 | 확인한 소스 경로와 이번 조치 | 남은 범위 |
| --- | --- | --- |
| `P0-SCREEN-046` / `IDEA-WF-DECLARATION-NAVIGATION-001` | `desktop/keyboard-defaults.cjs`의 Java·SQL `Ctrl+B`에서 일반 정의 명령과 Rocketbrain 선언·사용처 명령이 동시에 활성화됐다. 두 조건을 분리하고 `test/desktop-keyboard-defaults.test.js`에서 편집기 언어·신뢰·공급자별 활성 명령을 확인했다. | 실제 Java Ctrl+클릭·Ctrl+B 입력, 언어 엔진 응답과 원본 팝업 비교. [기존 팝업 감사](idea-declaration-candidate-popup-source-audit-094.md) |
| `P0-SCREEN-026` / `IMP-025` | 첫 Maven 가져오기의 배포판·wrapper, 로컬 저장소, 별도 importer JDK는 [가져오기 분기 원장](idea-import-flow-census-092.json)에 `source-partial`이다. 현재 `src/java/build-import-settings.js`에는 사용자 `settings.xml` 경로가 있으나 세 옵션의 독립적인 검토·JDT 반영 경로는 없다. | 설정 모델·오류·취소·재열기, 실제 Maven 첫 가져오기. |
| `P0-SCREEN-010` / `DG-062~064` | `src/ui/results.js`의 Revert Selected와 `Ctrl+Alt+Z`가 사각형 선택의 staged 셀을 한 번에 되돌리도록 연결했다. 범위 밖 수정·단일 셀·전체 Discard를 헤드리스 UI 시험에서 구분했다. | 원본·설치본의 도구막대 위치와 키 입력, 실제 DB 연결에서의 변경 전송 경계. [기존 그리드 범위](datagrip-grid-submit-source-20261203.md) |
| `P0-SCREEN-005` / `DG-047~048` | [Services 기록](datagrip-services-session-tree-20261203.md)의 세 세션 분배 모드는 현재 `src/db/services-model.js`에서 선택·라우팅되지 않는다. 트리는 현 연결의 세션 종류만 조립한다. | 모드별 편집기·introspection 세션 소유권과 설정 화면. |
| `P0-SCREEN-030` / `DG-WF-DRIVER-LIBRARIES-001` | [공급자 소스 감사](datagrip-provider-source-audit-115.md)의 51계열은 중앙 제한 경로 11·별도 MongoDB 1·전용 경로 미발견 39다. 사용자 JDBC 드라이버 선택을 22개 Basic 계열의 전용 지원으로 계산하지 않는다. | 공급자별 Driver/JAR/Class/URL → Test → Explorer와 오류·재연결. |

원본·설치본 쌍 수락은 기존 선택 화면 **0/322**, 공급자 연결 **0/357**, 키맵 **0/400**이다. 이 소스 수정으로 수락 수치를 올리지 않는다. 기존 `D:\Workspace\Rocketbrain\research\references.cany` 프로젝트에서 조회한 Craft Anything CLI 증거 21건은 주로 시작 화면 캡처여서 이 다섯 경로의 후속 입력을 증명하지 않는다. 다른 Craft 프로젝트의 전체 증거 수를 뜻하지 않는다.
