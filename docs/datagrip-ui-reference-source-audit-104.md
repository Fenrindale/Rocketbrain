# DataGrip 화면 후보 25개의 소스 진입점 대조

2026-12-05. [화면 흐름 후보 원장](datagrip-ui-reference-screen-candidates-104.json)의 25개를 Rocketbrain 현재 소스(`afe2f5d9`)에서 대조했다. [항목별 근거](datagrip-ui-reference-source-audit-104.json)는 해당 화면의 진입점과 관련 기능이 소스에 있는지 기록한다. 원본 DataGrip 화면 또는 Rocketbrain 설치본의 동작 판정은 아니다.

| 소스 판정 | 후보 수 | 대표 범위 |
| --- | ---: | --- |
| 전용 경로 일부 있음 | 3 | Menus and Toolbars, Quick Lists, Updates |
| 연관 경로만 있거나 필드가 부족함 | 10 | Plugins, SQL Documentation, 파일별 Code Style, Smart Keys |
| 조사한 등록 범위에서 전용 경로 미발견 | 12 | TODO 설정·도구창·자식 대화창, SQL Inlay Hints, Required Plugins, DB Scopes 등 |

설정 페이지 목록은 [`rocketbrainTitlebar.ts`](../desktop/workbench/rocketbrainTitlebar.ts)의 `settingsPages`와 실제 페이지 렌더·Apply 분기를 읽었다. 도구창은 Java와 Database 모드의 등록 목록을 따로 확인했다. `package.json`의 명령·뷰·설정·메뉴 등록, `src/db`의 SQL 언어 공급자, 업데이트 서비스도 검색했다. **전용 경로 미발견**은 이 범위의 결과다. Code OSS가 제공하는 편집기 기본 동작까지 없다고 단정하지 않는다.

가장 먼저 보완할 범위는 아래 순서로 잡는다.

1. DataGrip TODO 설정·패턴·필터 대화창과 TODO 도구창. 관련 후보 4개에 공통인 검색·탐색 경로가 없다.
2. SQL 문서 도구창. SQL hover는 있지만 DataGrip 모드에는 고정 가능한 Documentation 도구창이 없다.
3. SQL Inlay Hints. SQL 언어 공급자에 인레이 공급자와 전용 설정 경로가 없다.

이 25개는 기존 P0 **46화면·322관문**의 수락 분모에 합치지 않았다. 원본 설치본 직접 관찰 **0/25**, Rocketbrain 설치본 직접 관찰 **0/25**, 동일 입력 수락 **0/25**다. 다음에는 원본 화면에서 진입·입력·취소·결과를 관찰하고, 같은 데이터·입력으로 설치본을 따로 비교해야 한다.
