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

별도 후보 **14개**는 [판정 원본](ui-control-review-decisions-20261203.json)에 진입점과 기대 결과를 기록했다. 현재 181개 canonical 작업 흐름에 추가하지 않았고 구현 완료도 아니다. 특히 다음 구분이 기존 ID의 범위를 흐리지 않도록 필요하다.

조건 검토 표시는 374행에서 **470행**으로 늘었다. 새로 분리한 Oracle Debug, Shell Script, 브라우저 연계, tSQLt·utPLSQL의 96행을 포함한다. 이는 표시 조건을 최종 확정하거나 원본 설치본에서 조작했다는 뜻이 아니다.

| 공식 화면 근거 | 현재 ID와 다른 부분 | 후보 |
| --- | --- | --- |
| [Copy dialog](https://www.jetbrains.com/help/datagrip/2026.3/copy-dialog.html), [Move File](https://www.jetbrains.com/help/datagrip/2026.3/move-file-dialog.html), [Rename file](https://www.jetbrains.com/help/datagrip/2026.3/rename-dialog-for-a-file.html) | `DG-WF-PROJECT-001`의 프로젝트 열기·Files 트리와 파일 복사·이동·이름 변경, 참조 갱신은 다른 완료 결과 | `DG-UI-CAND-FILE-OPS-001` |
| [Log tab](https://www.jetbrains.com/help/datagrip/2026.3/log-tab.html), [Version Control tool window](https://www.jetbrains.com/help/datagrip/2026.3/version-control-tool-window.html) | `DG-088`의 SQL 파일 Git/diff와 브랜치·커밋 로그·incoming/update 도구창은 다른 화면 흐름 | `DG-UI-CAND-VCS-WINDOW-001` |
| [Run/Debug Configurations](https://www.jetbrains.com/help/datagrip/2026.3/run-debug-configurations-dialog.html), [Database script](https://www.jetbrains.com/help/datagrip/2026.3/run-debug-configuration-database-script.html) | `DG-044/045`의 현재 SQL 실행과 저장된 실행 구성·Before Launch·재실행은 다름 | `DG-UI-CAND-RUN-CONFIG-001` |
| [Services tool window](https://www.jetbrains.com/help/datagrip/2026.3/services-tool-window.html) | `DG-047/048/050`의 세션·트랜잭션·취소 기능이 Services 창의 선택·탭·콘솔 이동 화면까지 수용하지 않음 | `DG-UI-CAND-SERVICES-001` |
| [tSQLt](https://www.jetbrains.com/help/datagrip/2026.3/tsqlt-test.html), [utPLSQL](https://www.jetbrains.com/help/datagrip/2026.3/utplsql-test.html) | SQL Server·Oracle별 테스트 구성이고 MySQL/MariaDB 기본 범위로 간주할 수 없음 | `DG-UI-CAND-DATABASE-TESTING-001` |

`advanced-settings` 138행과 `settings-tools-database-other` 7행은 기존 DB 기능, 다른 설정 계약, 플러그인·OS 선택지가 섞여 있다. 한 페이지를 넓은 ID 하나에 넣으면 누락된 세부 동작이 가려진다. 다음 단계는 두 페이지의 각 행을 조건별로 나누고, 별도 후보 14개의 일곱 수락 관문을 확정해 canonical 원장에 채택할 항목을 결정하는 것이다. [Built-in IDE macros](https://www.jetbrains.com/help/datagrip/2026.3/built-in-macros.html)의 57행은 매크로 이름 참조표이지 UI 제어 항목이 아니다.

생성기는 원천 JSON의 SHA-256, 기존 원장 조각의 해시·크기, 현행 ID의 실재 여부, 후보 ID 중복, 처음 미연결 61페이지·696행의 판정 완전성, 행 ID 중복을 확인한다. 공식 URL과 일치하는 P0 화면 계약만 자동 연결한다. 원천이 바뀌면 판정을 다시 확인해야 검사에 통과한다.

```powershell
node scripts/link-ui-control-requirements.mjs --check
node --test test/ui-control-review.test.js
```
