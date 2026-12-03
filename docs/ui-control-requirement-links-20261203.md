# UI 컨트롤과 요구사항 ID 연결 감사

2026-12-03 기준. [기계 판독 연결 원장](ui-control-requirement-links-20261203.json)은 공식 IntelliJ IDEA 설정 4페이지의 226행과 DataGrip UI Reference 141페이지의 1,462행을 기존 요구사항 원장 216·181·45개 ID와 대조한다. 1,688행은 공식 문서의 표 행이며 기능 수나 완료율 분모가 아니다. [판정 원본](ui-control-review-decisions-20261203.json)은 첫 대조에서 남았던 DataGrip 61페이지·696행 모두를 페이지별로 검토한 결과다.

| 제품 | 공식 페이지 | 표 행 | 기존 ID가 있는 페이지 맥락 | ID 미연결 행 |
| --- | ---: | ---: | ---: | ---: |
| IntelliJ IDEA | 4 | 226 | 4페이지·226행 | 0 |
| DataGrip | 141 | 1,462 | 88페이지·869행 | 53페이지·593행 |
| 합계 | 145 | 1,688 | 92페이지·1,095행 | 53페이지·593행 |

처음 미연결 696행 중 **103행·8페이지**를 기존 ID에 *페이지 맥락으로만* 연결했다. 이 중 52행·5페이지는 Find, Oracle Debug, Notifications, Spelling의 기존 계약과 직접 맞는다. 51행·3페이지는 Run/Debug Configurations, Database Script, Services에 기존 계약이 일부만 있으므로 **별도 누락 후보도 함께 보존**했다. `page-context-only`는 그 화면이 기존 계약의 검수 위치라는 뜻이다. 표의 모든 버튼과 설정이 구현되거나 수락됐다는 뜻이 아니다. 행별 수락 계약 **0개**, 원본과 Rocketbrain 설치본의 동일 조건 완료 **0개**는 그대로다.

## 696행의 판정

| 분류 | 페이지 | 행 | 판정 |
| --- | ---: | ---: | --- |
| 기존 계약과 직접 겹치는 화면 | 5 | 52 | 현행 ID로 페이지 맥락 연결 |
| 기존 계약과 일부 겹치는 화면 | 3 | 51 | 현행 ID 연결과 신규 후보 동시 기록 |
| 별도 화면·동작 요구사항 후보 | 21 | 274 | 현행 ID 미연결 유지 |
| 공급자·플러그인 조건이 있는 별도 후보 | 3 | 61 | 조건을 기록하고 미연결 유지 |
| 공급자·파일 언어·플러그인 적용 범위 검토 | 8 | 56 | 설치 조건 미확정으로 미연결 유지 |
| 한 페이지의 행마다 다른 계약·조건 | 2 | 145 | 페이지 전체를 하나의 ID에 연결하지 않음 |
| 제어 항목이 아닌 매크로 참조표 | 1 | 57 | 표 행을 버튼 57개로 세지 않음 |
| 표 행이 없는 색인·설정 페이지 | 18 | 0 | 화면 경로는 보존, 행 수 없음 |

처음 분류한 별도 후보 **14개**는 [판정 원본](ui-control-review-decisions-20261203.json)에 진입점과 기대 결과를 기록했다. [혼합 설정 145행 판정](ui-control-mixed-row-decisions-20261203.json)에서는 별도 **37개 설정 영역 후보**도 기록했다. 후보 51개는 181개 canonical 작업 흐름에 추가하지 않았고 구현 완료도 아니다. 설정 영역 후보 한 개는 여러 행을 포함할 수 있으므로 기능 51개가 완성됐다는 뜻도 아니다. 특히 다음 구분이 기존 ID의 범위를 흐리지 않도록 필요하다.

조건 검토 표시는 374행에서 **470행**으로 늘었다. 새로 분리한 Oracle Debug, Shell Script, 브라우저 연계, tSQLt·utPLSQL의 96행을 포함한다. 이는 표시 조건을 최종 확정하거나 원본 설치본에서 조작했다는 뜻이 아니다.

| 공식 화면 근거 | 현재 ID와 다른 부분 | 후보 |
| --- | --- | --- |
| [Copy dialog](https://www.jetbrains.com/help/datagrip/2026.3/copy-dialog.html), [Move File](https://www.jetbrains.com/help/datagrip/2026.3/move-file-dialog.html), [Rename file](https://www.jetbrains.com/help/datagrip/2026.3/rename-dialog-for-a-file.html) | `DG-WF-PROJECT-001`의 프로젝트 열기·Files 트리와 파일 복사·이동·이름 변경, 참조 갱신은 다른 완료 결과 | `DG-UI-CAND-FILE-OPS-001` |
| [Log tab](https://www.jetbrains.com/help/datagrip/2026.3/log-tab.html), [Version Control tool window](https://www.jetbrains.com/help/datagrip/2026.3/version-control-tool-window.html) | `DG-088`의 SQL 파일 Git/diff와 브랜치·커밋 로그·incoming/update 도구창은 다른 화면 흐름 | `DG-UI-CAND-VCS-WINDOW-001` |
| [Run/Debug Configurations](https://www.jetbrains.com/help/datagrip/2026.3/run-debug-configurations-dialog.html), [Database script](https://www.jetbrains.com/help/datagrip/2026.3/run-debug-configuration-database-script.html) | `DG-044/045`의 현재 SQL 실행과 저장된 실행 구성·Before Launch·재실행은 다름 | `DG-UI-CAND-RUN-CONFIG-001` |
| [Services tool window](https://www.jetbrains.com/help/datagrip/2026.3/services-tool-window.html) | `DG-047/048/050`의 세션·트랜잭션·취소 기능이 Services 창의 선택·탭·콘솔 이동 화면까지 수용하지 않음 | `DG-UI-CAND-SERVICES-001` |
| [tSQLt](https://www.jetbrains.com/help/datagrip/2026.3/tsqlt-test.html), [utPLSQL](https://www.jetbrains.com/help/datagrip/2026.3/utplsql-test.html) | SQL Server·Oracle별 테스트 구성이고 MySQL/MariaDB 기본 범위로 간주할 수 없음 | `DG-UI-CAND-DATABASE-TESTING-001` |

## 혼합 설정 145행의 개별 판정

[DataGrip Advanced Settings](https://www.jetbrains.com/help/datagrip/2026.3/advanced-settings.html) 138행과 [Database > Other](https://www.jetbrains.com/help/datagrip/2026.3/settings-tools-database-other.html) 7행을 각 표 위치와 옵션 이름으로 고정하고, **일반 설정 89행, 공급자·플러그인·기능 조건부 55행, 현 Windows 설치본 대조에서 제외할 macOS 전용 1행**으로 나눴다. 각 행은 기존 기능 ID가 있더라도 해당 옵션의 동작이 별도 요구사항임을 나타내는 후보 ID를 가진다. 원본 문서가 표시하는 설정은 현재 원장의 화면 맥락에 연결하지 않았으며, 따라서 앞 표의 593개 ID 미연결 행과 설치본 완료 0건은 그대로다.

Advanced Settings의 37개 영역에는 각각 범위가 제한된 후보를 뒀다. 예를 들어 편집기 탭 7개 옵션은 탭 탐색·분할·핀 순서 후보에, Search Everywhere 13개 옵션은 결과 표시·순위·의미 검색 후보에 연결했다. Angular·Gradle·Docker·Kubernetes·Rails·Rake 등은 해당 지원을 켰을 때만 검토하는 조건을 행에 따로 남겼다. `Use words instead of symbols for macOS keyboard shortcuts`는 macOS 조건을 명시해 Windows 검증 분모에 끼워 넣지 않는다.

Database > Other의 7행은 각각 스키마 변경 대화창 취소 확인(`DG-078`), 유효한 루틴·뷰 소스 제출 미리보기(`DG-081`), DDL 매핑 추가 후 덤프 제안(`DG-WF-DDL-MAPPING-001`), 콘솔 문맥 템플릿 배치(`DG-041`), 가상 FK 열 패턴(`DG-025`), 새 콘솔 기본 해석 모드(`DG-032`), SQL 문장 구분자(`DG-045`)와 관련된다. 이 ID들은 **기존 기능의 맥락**이며 각 설정의 저장·재열기·실제 결과가 검증됐다는 뜻은 아니다. 후보 `DG-UI-CAND-DATABASE-OTHER-001` 아래에 행별 기대 효과를 별도로 기록했다.

다음 단계는 51개 후보별 원본 설정 열기·값 변경·저장·재열기·해당 동작 실행·Rocketbrain 설치본 비교를 수락 문장으로 세분화하고 canonical 원장에 채택할지 판정하는 것이다. [Built-in IDE macros](https://www.jetbrains.com/help/datagrip/2026.3/built-in-macros.html)의 57행은 매크로 이름 참조표이지 UI 제어 항목이 아니다.

생성기는 원천 JSON의 SHA-256, 기존 원장 조각의 해시·크기, 현행 ID의 실재 여부, 후보 ID 중복, 처음 미연결 61페이지·696행과 혼합 설정 145행의 판정 완전성, 행 위치·표시 이름 일치, 행 ID 중복을 확인한다. 공식 URL과 일치하는 P0 화면 계약만 자동 연결한다. 원천이 바뀌면 판정을 다시 확인해야 검사에 통과한다.

```powershell
node scripts/link-ui-control-requirements.mjs --check
node --test test/ui-control-review.test.js
```
