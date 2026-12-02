# UI 컨트롤과 요구사항 ID 연결 원장

2026-12-03 기준. [기계 판독 연결 원장](ui-control-requirement-links-20261203.json)은 IntelliJ IDEA 공식 설정 4페이지의 226행과 DataGrip 공식 UI Reference 141페이지의 1,462행을 기존 요구사항 원장에 **페이지 맥락으로만** 연결한다. 합계 1,688행은 문서의 표 행이며 새 제품 기능 수나 완료율 분모가 아니다.

| 제품 | 공식 페이지 | 표 행 | 현행 ID가 있는 페이지 맥락 | ID 미연결 행 |
| --- | ---: | ---: | ---: | ---: |
| IntelliJ IDEA | 4 | 226 | 4페이지·226행 | 0 |
| DataGrip | 141 | 1,462 | 80페이지·766행 | 61페이지·696행 |
| 합계 | 145 | 1,688 | 84페이지·992행 | 61페이지·696행 |

`page-context-only`는 해당 화면이 기존 기능이나 작업 흐름을 검수할 **후보 위치**라는 뜻이다. 각 표 행이 그 ID의 모든 입력·오류·성공 조건을 충족한다는 뜻이 아니다. 공식 URL이 정확히 일치하는 P0 화면 계약은 DataGrip `Output and Results`의 `P0-SCREEN-004` 한 페이지에만 추가했다. 행 단위 수락 계약 **0개**, 원본과 Rocketbrain 설치본의 동일 조건 완료 **0개**를 유지한다.

DataGrip의 미연결 696행은 과거 분류의 `existing-gap-group` 31페이지·482행과 공급자/플러그인 조건을 살펴야 하는 `settings-vendor-plugin` 22페이지·214행이다. 별도의 설명 전용 8페이지에는 표 행이 없다. 과거 `DG-GAP-*`와 `DG-OPTIONAL-*` 표기는 현행 canonical 요구사항 ID가 아니므로 `unresolvedPriorIds`에만 보존했다. 임의로 기존 ID에 끼워 넣거나 696개 독립 기능을 만들지 않았다.

IntelliJ Advanced Settings 160행과 DataGrip의 공급자/플러그인 분류 214행, 합계 **374행**은 제품·플러그인·OS·프로젝트 조건 검토가 필요하다. 이 표시도 실제 설치본에서 보이는 조건을 확정한 결과가 아니다. 다른 페이지의 적용 조건 역시 아직 개별 판정하지 않았다.

각 행의 안정 식별자는 IntelliJ 페이지 번호와 공식 Markdown 행 번호, DataGrip 페이지 slug와 HTML 표/행 위치로 만든다. 생성기는 두 원천 JSON의 SHA-256, 기존 원장 매니페스트와 조각의 해시·크기, 216·181·30개 현행 ID 집합, 행 ID 중복을 확인한다. 공식 URL과 같은 화면 계약만 자동 연결한다. 원천이 바뀌면 추정 매핑을 이어 쓰지 않고 다시 검토한다.

```powershell
node scripts/link-ui-control-requirements.mjs --check
```

다음에는 미연결 31개 DataGrip gap 페이지와 22개 조건부 페이지를 실제 사용 조건별로 검토하고, 원본 Craft Anything CLI 관찰과 Rocketbrain 설치본 입력을 같은 프로젝트·프로필에서 기록한다. 그 결과를 바탕으로 행별 수락 조건과 기존 ID의 관계를 확정한다.
