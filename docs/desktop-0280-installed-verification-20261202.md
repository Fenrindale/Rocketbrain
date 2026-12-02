# Desktop 0.28.0 설치본 검증 기록 (2026-12-02)

[0.28.0 개발 채널 릴리스](https://github.com/Fenrindale/Rocketbrain/releases/tag/desktop-v0.28.0)에는 아래 최종 설치본과 동일한 Windows 설치 파일 및 대응하는 업데이트 JSON이 공개돼 있다.

## 패키지와 판정 범위

Desktop 버전은 `0.28.0`, 내장 확장 버전은 `0.182.0`이다. 같은 버전 번호로 여러 설치 파일을 만들었으므로 SHA-256과 설치본별 증거를 함께 기록한다. 설치 파일의 해시와 각 `desktop-package-receipt.json`의 해시를 대조했다.

| 설치 파일 폴더 | SHA-256 | 현재 판정 |
| --- | --- | --- |
| `D:\Workspace\Rocketbrain-Desktop-0280` | `8742494837e472f9ef79b16d3bbe715c57de73b9af7333784ab0bbfaf17abec8` | Java 가져오기와 MySQL·MariaDB 기능을 격리 설치본에서 검증했다. 기본 DB 패널 높이는 실패했다. |
| `D:\Workspace\Rocketbrain-Desktop-0280-final` | `b3ae9e948d9646b6f3c72e8785abb53a4b2a39d3fbe05d9a3257f7f8a745181f` | 패키지 해시 확인. 아래 기능 영수증과 구분한다. |
| `D:\Workspace\Rocketbrain-Desktop-0280-final2` | `ebaced86c51681b473a0ed56784317ef10c9e25ffa8c6476a997f1c7bd06611e` | MySQL·MariaDB 기능과 기본 DB 패널 높이를 격리 설치본에서 다시 검증했다. |
| `D:\Workspace\Rocketbrain-Desktop-0280-final3` | `49e93907acd77c344a5ce372cd16508925f11f9e02f671cccbdb6ac41f295334` | Structure 첫 클릭과 MySQL·MariaDB 기능을 격리 설치본에서 확인했다. |

네 번째 패키지의 workbench SHA-256은 `5735397605463c3c7eafefcbe0ec5274d4124b377d93f42201f9bdac0ade5ce4`, 내장 VSIX SHA-256은 `664e3953dd3ae061a048edc3920c49be6e1132934cbcd3896be54191c5f520be`이다. 파일과 패키지 영수증의 해시가 일치한다. 서로 다른 workbench 바이트의 성공 결과를 새 파일의 검증으로 옮겨 판정하지 않는다.

## 재패키지 전 0.28.0에서 직접 확인한 결과

| 영역 | 설치본에서 확인한 작업 | 증거와 한계 |
| --- | --- | --- |
| Java 프로젝트 가져오기 | 격리 설치본에서 Maven Spring 프로젝트의 `rb24-app`, `rb24-consumer`, `rb24-core`와 집계 모듈, Gradle Spring 프로젝트의 `app`, `core`를 가져왔다. 두 확인 대화창의 `Continue`는 대상 설치본 프로세스와 버튼을 확인한 뒤 눌렀다. | `D:\Workspace\Rocketbrain-Java-Import-0280\evidence\installed-java-import-summary.json` 및 각 `successScreenshot`. 이 결과는 재패키지 전 설치본에 한정된다. |
| MySQL 8.4.13 | 설치본에서 데이터 소스 Test Connection·Save and Connect, SQL `Ctrl+Enter`, 결과 그리드의 편집·Review·Apply·Commit과 별도 SQL 조회, `Ctrl+Alt+Shift+F` 검색 결과를 확인했다. | `D:\Workspace\Rocketbrain-DB-0280\installed-LwFjQb\desktop-native-receipt.json`. 테이블 미리보기 첫 행은 기본 패널 높이에서 가려져 `Maximize Panel`로 열었다. |
| MariaDB 11.4.8 | MySQL과 같은 연결·SQL·그리드 편집·커밋 후 조회·전체 검색 경로를 확인했다. DB 모드에서 Files 옆에 `OUTLINE` 탭이 보이지 않았다는 기록도 있다. | `D:\Workspace\Rocketbrain-DB-0280\installed-jOh2js\desktop-native-receipt.json`. 테이블 첫 행은 역시 기본 패널에서 가려졌다. Java `Structure` 버튼은 있었지만 오른쪽 `STRUCTURE` 창이 보였다는 판정은 얻지 못했다. |

오른쪽 `OUTLINE` 탭의 기본 배치 수정은 소스 테스트 `test/desktop-workbench.test.js` 61개가 통과했다. 이 테스트는 Java·DB 기본 모드 전환과 양쪽 사용자 지정 배치를 다루지만, 설치본에서 사용자 지정 배치를 저장·복원한 증거는 아니다.

## 세 번째 0.28.0 설치본에서 다시 확인한 DB 기능

`D:\Workspace\Rocketbrain-Desktop-0280-final2`의 설치본 workbench SHA-256은 두 영수증 모두 `3de73024929a93ccff309973357078c891cf8b1c2176f34d49cd15534e03c8c8`로 기록됐다.

| 엔진 | 격리 설치본 결과 | 영수증 |
| --- | --- | --- |
| MySQL 8.4.13 | Files·데이터 소스 Test Connection·Save and Connect, SQL `Ctrl+Enter`, **기본 높이에서 첫 편집 가능 행 표시**, 그리드 편집·Review·Apply·Commit·별도 SQL 조회, `Ctrl+Alt+Shift+F` 검색 통과 | `D:\Workspace\Rocketbrain-DB-0280-final2\installed-VkGlVI\desktop-native-receipt.json` |
| MariaDB 11.4.8 | 같은 순서의 연결·SQL·기본 높이 첫 행·그리드 편집과 커밋 후 조회·전체 검색 통과 | `D:\Workspace\Rocketbrain-DB-0280-final2\installed-V4bsnp\desktop-native-receipt.json` |

두 격리 서버 모두 영수증에 종료 상태가 기록됐다. 이 설치본의 DB 결과는 Java Structure rail 수정이 들어갈 다음 패키지의 검증 결과가 아니다.

## 네 번째 0.28.0 설치본에서 확인한 결과

| 영역 | 격리 설치본 결과 | 영수증·화면 |
| --- | --- | --- |
| Java Structure 첫 클릭 | Maven Spring 프로젝트를 UI에서 가져와 Java Ready 상태와 `MavenContractApplication.java`가 열린 것을 확인했다. **Structure** rail 버튼을 첫 클릭하자 버튼의 `aria-pressed`가 `false`에서 `true`로 바뀌고, 편집기 오른쪽 x=1140~1440의 300px 도크에 `OUTLINE` 헤더와 클래스·생성자·메서드 트리가 나타났다. | `D:\Workspace\Rocketbrain-Java-Import-0280-final3\evidence\java-import-Ej6SB2\structure-final3-verified.json`의 `passed:true`, `structure-final3-first-click.png`. 초기 원시 JSON의 `structureVisibleAfterClick:false`는 `Structure`라는 헤더 텍스트 검색 결과이며, 실제 헤더는 `OUTLINE`이다. |
| MySQL 8.4.13 | 데이터 소스 Test Connection·Save and Connect, SQL `Ctrl+Enter`, 기본 높이의 첫 편집 행 표시, 그리드 편집·Review·Apply·Commit·별도 SQL 조회, `Ctrl+Alt+Shift+F` 검색 통과 | `D:\Workspace\Rocketbrain-DB-0280-final3\installed-h7Gh6f\desktop-native-receipt.json`. 설치된 workbench SHA-256은 위 `final3` 패키지와 같은 `5735397605463c3c7eafefcbe0ec5274d4124b377d93f42201f9bdac0ade5ce4`이다. |
| MariaDB 11.4.8 | MySQL과 같은 데이터 소스 연결·SQL 실행·기본 높이의 첫 편집 행·그리드 편집과 커밋 후 외부 조회·전체 행 검색을 확인했다. | `D:\Workspace\Rocketbrain-DB-0280-final3\installed-UBENdp\desktop-native-receipt.json`, `desktop-db-default-table-grid.png`. 설치된 workbench SHA-256은 같은 `5735397605463c3c7eafefcbe0ec5274d4124b377d93f42201f9bdac0ade5ce4`이다. |

두 DB 영수증은 기본 패널 크기에서 SQL 결과와 편집 가능한 첫 테이블 행이 모두 보인다고 기록하며, `Maximize Panel` 조작을 요구하지 않는다. Java Structure가 **첫 클릭으로 열리는 것**도 확인했다. Java↔DB 모드 전환 후 Structure 복원이나 사용자 지정 View 배치 복원은 아직 확인하지 않았다.

## Craft Anything CLI 관찰 범위

- 원본 DataGrip 2026.3을 별도 `DATAGRIP_PROPERTIES` 프로필로 실행한 clean-room CLI 캡처 `ev_e127c4da3e137ccf5540d53bde20b4fede96e92520315e07caf94adae5568919`는 **Import Settings** 화면만 담았다. Data Sources and Drivers 내부 대화창은 열거나 촬영하지 못했다. 해당 팝업의 좌우 영역과 탭 구성 비교는 [DataGrip 공식 문서](https://www.jetbrains.com/help/datagrip/data-sources-and-drivers-dialog.html)와 Rocketbrain 소스에 따른 요구사항 대조이며 직접 관찰 판정이 아니다.
- 재패키지 전 Rocketbrain 0.28 격리 설치본의 clean-room CLI 캡처 `ev_65c15fa619e4770a50ff86917da79933beb42c9ec214efd1a56bcb05e4f1b315`는 `D:\Workspace\Rocketbrain-Outline-Audit\rocketbrain-0280-craft.png`의 **Import Settings** 화면까지 확인했다. Windows UI Automation 트리는 창·제목 표시를 포함한 14개 노드만 반환했고, 내부 `Skip Import`, Database, Files, Structure 버튼은 노출하지 않았다. 이 캡처만으로 해당 버튼의 작동이나 오른쪽 도구창 배치를 판정할 수 없다.
- `final3` 설치본도 clean-room Craft Anything CLI로 첫 실행 화면만 촬영했다: `ev_741b04d9c81854880ba2766b0e96b5cd96c3dabeae24cbf6dca977213a134a6f`, `D:\Workspace\Rocketbrain-DB-0280-final3\craft-probe\first-run.png`와 `first-run-ui.json`(14개 노드). DB 버튼 클릭과 Java Structure 판정은 위의 별도 설치본 영수증·화면에 근거한다.

## 남은 설치본 대조

- `Rocketbrain-Desktop-0280-final3` 설치본에서 **Database Files 오른쪽 도크의 `OUTLINE` 부재**, Java↔DB 전환 후 **Structure 복원**, 사용자 지정 `View` 배치 저장·전환·복원은 아직 성공 판정이 없다. Structure 첫 클릭은 위와 같이 확인했다.
- 첫 0.28 격리 설치본을 로컬 DevTools 프로토콜로 열려던 `Start-Process` 명령 두 건은 자동 승인 검토에서 `blocked by policy`로 거부됐다. 도구가 제공한 사유는 이 문구뿐이다. 이후 포트 없는 Craft CLI 캡처로 첫 실행 화면만 확인했다. 이 경로로 수행하지 못한 버튼 클릭은 별도 설치본 영수증 없이 검증 완료로 표시하지 않는다.
