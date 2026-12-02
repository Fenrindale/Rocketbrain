# Desktop UI 기준선: 빈 홈과 Clone

2026-12-02에 **격리된 Rocketbrain Desktop 0.28.1 설치본**과 IntelliJ IDEA·DataGrip의 빈 프로젝트 화면을 비교했다. 이 문서는 버튼의 위치와 그 버튼을 누른 뒤의 흐름만 다룬다. 색상, 아이콘 모양, 픽셀 오차는 판정하지 않았다.

## 근거와 범위

- Rocketbrain 실행 파일: `D:/Workspace/Rocketbrain-Desktop-0281-final3/installed-isolated/Rocketbrain.exe`. 새로운 `--user-data-dir`과 별도 확장 디렉터리에서 실행했고 개인 프로젝트를 열지 않았다. 설치 receipt의 Desktop 버전은 `0.28.1`, 내장 Rocketbrain 확장은 `0.182.1`이다. `RocketbrainDesktop-0.28.1-win32-x64-setup.exe`의 실측 SHA-256은 receipt의 `cbfcb77f2e57f281f553169d5fe21ac0431db5d2a806b80352be995b09a5e4b2`와 일치했다. 코어 `product.json`의 `1.143.17232`는 Desktop 릴리스 버전으로 사용하지 않는다.
- `E1`: 위 설치본을 별도 프로필에서 실행하고 실제 버튼을 눌러 캡처. 현재 화면 캡처와 DOM 기록은 로컬 전용 `D:/Workspace/Rocketbrain-UI-Census-20261202/`에 보관한다. 프로필별 시험 프로세스는 종료했다.
- `E2`: 로컬 원본 프로그램 관찰 캡처 및 [IntelliJ 직접 조작 기록](idea-functional-inventory-20261202.md). IntelliJ 화면은 `D:/Workspace/Rocketbrain-GHE-Reference-20261202/interactive-home.png`, `clone-entry.png`, `clone-ghe-tab.png`, `repo-url-typed-correct.png`; DataGrip 화면은 `D:/Workspace/Rocketbrain-Reference-Audit-20261202/datagrip-after-skip-craft.png`. 원본 캡처에는 로컬 사용자 경로가 표시되어 있으므로 저장소에 복사하지 않았다.
- `U`: 해당 조작의 성공·실패를 이번 조사에서 실행하거나 관찰하지 않음. 합성 URL `https://ghe.example.test/team/sample.git`은 Quick Pick에 **입력만** 했고 Enter, 인증, 네트워크 요청, 복제는 하지 않았다.

## IntelliJ IDEA Home ↔ Rocketbrain Java Home

두 화면 모두 프로젝트가 없는 상태다. Rocketbrain 첫 실행의 Import Settings에서 `Skip Import`를 눌러 빈 Home을 표시했다.

| 위치·동작 | IntelliJ IDEA 원본 (`E2`) | Rocketbrain 설치본 (`E1`) | 판정 |
| --- | --- | --- | --- |
| 상단 프로젝트 선택 | `IntelliJ IDEA Home` 제목과 드롭다운 | `Home` 제목, 드롭다운 없음; 같은 상단 줄에 Java·Database 모드 토글 | 위치·동작 차이, P1 |
| 왼쪽 시작 버튼 | `Open`, 드롭다운 화살표가 있는 `New`, `Clone Repository` | `Open`, `New`, `Clone`, 별도 `Import`를 같은 수직 영역에 배치 | `New` 분기와 `Clone` 명칭·흐름 차이, P0 Clone |
| 최근 프로젝트 | 시작 버튼 아래 같은 패널에 검색 줄과 빈 목록 | 별도 `Recent Projects` 제목·메뉴 뒤 검색 줄과 빈 목록 | 구조 차이, P1 |
| 중앙 빠른 작업 | `New Markdown File`, `Open File`, `Open Terminal` | `New File`, `Open File`, `Terminal` | 구체 동작·명칭 차이, P1 |
| 하단 시작 설정 | 중앙 패널 하단 `Plugins`, `Theme` | 해당 위치에 없음 | 위치 누락, P1 |
| 왼쪽 도구 레일 | 위쪽 프로젝트/도구 전환, 아래쪽 실행·터미널·문제 | 위쪽 파일·교육 아이콘, 아래쪽 도구·실행·터미널·문제·Git | 순서·구성 차이, P1 |

Rocketbrain 증거는 `02-java-home.png/.json`이다. 이 비교는 빈 화면의 **표시 위치**만 확인한다. 각 버튼의 프로젝트 생성 결과와 최근 프로젝트 열기 결과는 `U`다.

## `Clone Repository` ↔ `Clone` 실제 클릭

| 검사 항목 | IntelliJ IDEA 원본 (`E2`) | Rocketbrain 설치본 (`E1`) | 판정 |
| --- | --- | --- | --- |
| 진입 위치·활성 조건 | 빈 Home 왼쪽 `Clone Repository`; 프로젝트 없이 활성 | 빈 Home 왼쪽 `Clone`; 프로젝트 없이 활성, 클릭 확인 | 진입은 있음 |
| 첫 팝업 종류·위치 | 중앙의 `Clone Repository` 독립 대화상자 | 상단의 Code OSS Quick Pick 입력·결과 목록 | **P0 구조·흐름 불일치** |
| 분기 | 왼쪽에 `Repository URL`, `GitHub`, `GitHub Enterprise`, `GitLab` 4개 선택지 | 빈 입력에서는 `Clone from GitHub` 1개 후보; 합성 URL 입력 시 `Clone from URL`과 `Clone from GitHub` 2개 후보 | **P0 GHE/GitLab 명시 분기 누락** |
| Repository URL 입력 | `Version control: Git`, URL, `Clone into`, 폴더 선택, shallow clone/commit 수, 하단 Clone/Cancel | 상단 URL 입력·후보 목록. 같은 화면에 대상 폴더·shallow clone·Clone/Cancel 버튼 없음 | **P0 필드·제출 흐름 불일치** |
| GHE 선택 | `GitHub Enterprise` 탭에서 `Server`, `Token`, `Generate…`, `Log In`, 필요한 scope 안내 표시 | 같은 첫 팝업/URL 입력 상태에서 GHE 탭·서버·토큰 입력 없음 | **P0 전용 인증 흐름 미노출**. 뒤 단계의 인증 기능 존재 여부는 `U` |
| 취소 | `Cancel` 버튼을 눌러 Home으로 돌아옴을 확인. 창 닫기 버튼도 보임 | `Escape`로 Quick Pick 닫힘을 확인. 가시적인 Cancel 버튼은 없음 | 취소 조작·가시성 차이 |
| 성공 결과 | 합성 URL을 입력한 상태에서 Clone 버튼 활성만 관찰; 실제 복제 결과 `U` | `Clone from URL` 후보가 나타나는 것만 관찰; Enter 이후 단계와 실제 복제 결과 `U` | 성공 여부 판정 보류 |

Rocketbrain 증거는 `03-clone-entry.png/.json`과 `03a-clone-synthetic-url.png/.json`이다. 명시적인 GHE 탭이 없다는 관찰을 실제 GHE 복제 불가의 증거로 확대하지 않는다.

## DataGrip 빈 화면 ↔ Rocketbrain Database Mode

두 화면 모두 데이터 소스를 등록하지 않은 상태다. Rocketbrain Java Home에서 상단 `Database Mode`를 눌러 전환했다.

| 위치·동작 | DataGrip 원본 (`E2`) | Rocketbrain 설치본 (`E1`) | 판정 |
| --- | --- | --- | --- |
| 진입·상단 도구 | 프로젝트 `default`/Version Control, 가운데 DB 도구 아이콘, 우측 `New Session` | `Database Project`/Git, DB 도구 아이콘, `Run SQL` 및 Java·Database 토글 | 프로젝트·세션 진입의 위치·흐름 차이, P1 |
| 왼쪽 Database Explorer | `Create Data Source` 아래 PostgreSQL, MySQL, Microsoft SQL Server, `All Data Sources` | MySQL, MariaDB, `Choose Data Source…` | **P0 기본 소스 그룹 및 원본 순서·위치 불일치**. Choose Data Source의 전체 지원 목록은 `U` |
| 클라우드·데모 그룹 | `Connect to Cloud Provider`: Google Cloud/AWS/Azure; `Explore Demo Databases`: PostgreSQL/MySQL/SQLite | 같은 위치에 그룹·버튼 없음 | **P0 시작 그룹 누락**. 숨은 메뉴/기능 존재 여부는 `U` |
| 중앙 시작 동선 | `New Agent Session`, `New Data Source`, `Online Help`; 아래 Quick Tour | `New Data Source` 한 버튼 | **P0 시작 동선 누락** |
| 하단 시작 설정 | `Plugins`, `Theme`, `Keymap` | 해당 위치에 없음 | P1 위치 누락 |

Rocketbrain 증거는 `04-database-home.png/.json`이다. DataGrip 원본은 단일 빈 화면 캡처이므로 위 버튼을 눌렀을 때 열리는 창과 성공 결과는 `U`다.

## 다음 구현 요구

1. **P0:** 빈 Java Home의 Clone 버튼에서 원본과 같은 위치의 대화상자 및 네 분기, URL/대상/얕은 복제 필드, GHE 서버·토큰 입력 흐름, 취소/검증/성공 상태를 제공한다. 실제 GHE 인증·복제는 별도 격리 시험에서 검증한다.
2. **P0:** Database Explorer의 기본 데이터 소스·클라우드·데모 시작 그룹과 중앙 시작 동선을 원본과 같은 영역·순서로 배치한다. 실제 지원하지 않는 공급자는 기능 구현 상태를 분명히 표시하고 요구사항 장부와 연결한다.
3. **P1:** Home 제목 드롭다운, New 분기, 최근 프로젝트 검색, 하단 설정, 도구 레일·상단 세션 제어의 위치와 작동 결과를 화면별로 대조한다.

각 항목은 화면 존재만으로 완료 처리하지 않는다. 같은 상태에서 해당 위치를 직접 눌러 팝업, 입력, 취소, 성공 결과를 재관찰해야 한다.
