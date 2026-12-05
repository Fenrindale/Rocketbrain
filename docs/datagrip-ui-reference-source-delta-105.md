# DataGrip 화면 후보 소스 재대조 0.105

2026-12-05. [기존 25개 후보](datagrip-ui-reference-screen-candidates-104.json) 중 Code Folding, File Colors, Scopes 세 화면의 제한된 소스 진입점을 [항목별 원장](datagrip-ui-reference-source-delta-105.json)에 갱신했다. SQL Documentation은 기존 한 후보 안에서 DB 탐색기 객체와 결과 셀 진입점까지 넓혔다.

| 소스 판정 | 0.104 | 현재 |
| --- | ---: | ---: |
| 전용 경로 일부 있음 | 9 | 12 |
| 연관 경로만 있거나 필드가 부족함 | 9 | 9 |
| 조사한 등록 범위에서 전용 경로 미발견 | 7 | 4 |

[Code Folding](datagrip-code-folding-source-105.md)은 일부 접기 설정, [Scopes](datagrip-scopes-source-105.md)는 제한된 프로젝트 상대 경로 패턴과 TODO 연동, [File Colors](datagrip-file-colors-source-105.md)는 로컬 Scope 색과 활성 탭 적용, [Documentation](datagrip-sql-documentation-entries-source-105.md)은 탐색기·그리드 진입점을 다룬다. 원본 DataGrip 및 Rocketbrain 설치본에 같은 입력을 보낸 결과는 이 판정에 포함하지 않았다. 25개 후보의 동일 입력 수락은 **0/25**이며 기존 P0 322관문에도 추가하지 않았다.
