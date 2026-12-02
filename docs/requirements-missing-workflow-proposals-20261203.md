# 요구사항 원장 보완 제안 — 2026-12-03

이 문서는 IntelliJ IDEA·DataGrip **2026.3 공식 도움말**과 [요구사항 원장](requirements-coverage-ledger-20261202.md)의 교차 검사 결과다. 아래 후보는 정식 요구사항으로 채택되어 원장에 반영됐다. 원본 설치본 조작이나 Rocketbrain의 동작 검증 결과는 아니다. 기본 기능은 216개, 작업 흐름은 181개다. 이후 별도 [화면 계약 감사](p0-screen-contracts-round6-20261203.md)에서 P0 화면 5개를 더해 현재 선택된 화면 계약은 30개다.

## IntelliJ 프로젝트 진입: 하나의 항목을 다섯 수용 흐름으로 분해

과거 `IDEA-WF-IMPORT-001`은 Open·외부 모델 가져오기·기존 소스로 프로젝트 만들기·New Project·VCS Clone을 한 번에 판정했다. 이 ID는 **대체 이력에만 남고 계수되지 않는다.** 다섯 ID가 이를 대체하여 순증은 4개다. 병합 별칭 10개는 보존한다. `IDEA-OFFICIAL-GAP-025`는 기존 소스·외부 모델을 함께 언급하므로 `SOURCE-IMPORT`에 귀속하고 `MODEL-IMPORT`도 적용 대상으로 기록한다. Eclipse 전용 `026`은 `MODEL-IMPORT`에 귀속한다. 공통 후속 관문 `032`는 다섯 흐름 모두에 적용한다.

| 대체 ID·우선순위 | 기존 별칭 | 고유 진입과 완료 결과 | 공식 근거 |
| --- | --- | --- | --- |
| `IDEA-WF-LOCAL-OPEN-001` · P0 | `024/027` | Home **Open**·File > Open에서 폴더나 `pom.xml`을 선택한다. Gradle은 프로젝트 폴더를 열며, 모델 후보를 선택하면 빌드 도구창과 모듈이 로드된다. | [Import projects](https://www.jetbrains.com/help/idea/2026.3/import-project-or-module-wizard.html), [Maven](https://www.jetbrains.com/help/idea/2026.3/maven-support.html), [Gradle](https://www.jetbrains.com/help/idea/2026.3/gradle.html) |
| `IDEA-WF-MODEL-IMPORT-001` · P0 | `026`, `025`의 외부 모델 분기 | File > New > **Project from Existing Sources**에서 **Import project from external model**을 택하고 Maven·Gradle·Eclipse 모델로 가져온다. | [Import projects](https://www.jetbrains.com/help/idea/2026.3/import-project-or-module-wizard.html) |
| `IDEA-WF-SOURCE-IMPORT-001` · P0 | `025`의 기존 소스 분기 | 같은 진입에서 **Create project from existing sources**를 택해 이름·위치·형식·소스 루트·라이브러리·모듈·SDK를 지정한다. | [Import projects](https://www.jetbrains.com/help/idea/2026.3/import-project-or-module-wizard.html) |
| `IDEA-WF-NEW-PROJECT-001` · P0 | `033` | Home **New > Project**·File > New Project에서 언어·빌드 시스템·JDK·Git·샘플 코드 또는 Empty/프레임워크 템플릿을 정해 새 프로젝트를 만든다. | [Create a new project](https://www.jetbrains.com/help/idea/2026.3/new-project-wizard.html) |
| `IDEA-WF-VCS-CLONE-001` · P0 | `031` | Home **Clone Repository**·Git > Clone·File > New > Project from Version Control에서 직접 URL 또는 호스팅 계정을 선택한다. GitHub Enterprise는 별도의 서버 URL·토큰 계정 경로이며 복제 후 프로젝트 열기·신뢰·모델 선택으로 이어진다. | [Set up a Git repository](https://www.jetbrains.com/help/idea/2026.3/set-up-a-git-repository.html), [Set up a GitHub account](https://www.jetbrains.com/help/idea/2026.3/set-up-a-github-account.html) |

각 항목의 일곱 수용 관문은 다음과 같이 분리한다. `진입 / 활성 조건 / 창·팝업 / 입력·취소 / 실패 / 성공 / 재시작·보존` 순서다.

| 후보 | 일곱 관문의 수용 개요 |
| --- | --- |
| `LOCAL-OPEN` | Home·File Open / 폴더, POM, Gradle, 기존 창 / 선택기·모델 후보·창 선택 / 모델 변경·각 단계 취소 / 손상된 경로·빌드 실패 / Project·Maven/Gradle·탐색 활성 / 최근 프로젝트·모델·JDK 복원 |
| `MODEL-IMPORT` | Existing Sources > external model / Maven·Gradle·Eclipse, 복수 모델 / 모델 선택 창·동기화 / 모델 변경·취소 / 모델 충돌·의존성 실패 / 가져온 모듈·루트·빌드 도구창 / 선택 모델·링크 보존 |
| `SOURCE-IMPORT` | Existing Sources > create from sources / 기존 비표준 소스·기존 `.idea` / 이름·형식·루트·라이브러리·모듈·SDK 단계와 덮어쓰기 경고 / 각 단계 수정·뒤로·취소 / 경로 충돌·SDK 오류 / 선택 루트와 라이브러리로 프로젝트 생성 / 재열기 뒤 구성 보존 |
| `NEW-PROJECT` | Home·File New Project / 빈 프로젝트·Java·Maven·Gradle·프레임워크, JDK 유무 / 왼쪽 템플릿 목록·옵션·JDK 선택·다운로드 / 옵션 변경·취소 / 위치 충돌·다운로드 실패 / 선택 빌드 시스템의 새 프로젝트 생성 / 새 프로젝트 기본값과 실제 프로젝트 설정 보존 |
| `VCS-CLONE` | Home·Git·VCS·File Clone / 공개 URL·기업 서버 계정·인증 실패·기존 대상 폴더 / 서버·계정·저장소·경로·shallow clone·열기·신뢰 / URL·계정·대상 변경과 단계별 취소 / 인증·TLS·경로·submodule 실패 / Git 루트·모듈·빌드 모델·탐색 활성 / 계정·최근 프로젝트·신뢰·Git 루트 보존 |

공통 후속 관문은 새 항목으로 중복 계수하지 않는다. **신뢰/Safe Mode**는 `IDEA-118`과 기존 별칭 `IDEA-OFFICIAL-GAP-032`, **Maven·Gradle 모델과 동기화**는 `IDEA-069/070/071`, **창 선택·최근 프로젝트**는 `IDEA-OFFICIAL-GAP-119`, **새 프로젝트 기본 설정**은 `IDEA-OFFICIAL-GAP-124`에 연결한다. 임의 파일을 프로젝트 없이 여는 경로는 `IDEA-OFFICIAL-GAP-122`다. P0 화면 `001`은 Project 트리, `012`는 Maven·Gradle 창, `023`은 Project Structure, `006`은 설정·플러그인으로 결과를 교차 확인한다. 처음 25개 화면에는 프로젝트 진입 전체를 단독으로 수용하는 화면 ID가 없었으며, 후속 [화면 계약](p0-screen-contracts-round6-20261203.md)에 가져오기·New Project·신뢰·Enterprise Clone 화면을 따로 추가했다. [Project security](https://www.jetbrains.com/help/idea/2026.3/project-security.html)와 [Project analysis](https://www.jetbrains.com/help/idea/2026.3/project-analysis.html)를 후속 관문 근거로 사용한다.

## DataGrip에서 독립 계약이 빠진 흐름

아래 네 개는 기존 기능과 **다른 입력·대화창·결과**가 있어 새 작업 흐름으로 반영했다. 관련 기존 ID를 대체하거나 완료로 간주하지 않는다.

### `DG-WF-VCS-CLONE-001` · P0

`DG-WF-PROJECT-001`은 프로젝트 Open·Attach를, `DG-088`은 SQL 파일 Git 추가·커밋을 수용한다. 복제해서 **새 프로젝트로 열기**와 **기존 프로젝트에 디렉터리로 붙이기**는 별도 경로다. 공식 문서는 후자에서 복제 뒤 Don't Open, Files의 Attach Directory, VCS Directory Mapping까지 요구한다. GitHub Enterprise 계정은 GitHub 플러그인 활성화, 서버 URL·토큰 입력 경로가 있다. [Git 저장소](https://www.jetbrains.com/help/datagrip/2026.3/set-up-a-git-repository.html), [GitHub 계정](https://www.jetbrains.com/help/datagrip/2026.3/set-up-a-github-account.html).

일곱 관문: Git/VCS Clone / 새 프로젝트·기존 프로젝트, 직접 URL·기업 계정 / URL·저장소·대상·신뢰·Attach·Mapping / 선택 변경·취소 / 인증·TLS·경로·매핑 실패 시 기존 소스 보존 / 새 프로젝트 또는 Files에 연결된 Git 루트 / 계정·첨부 디렉터리·매핑 재열기 보존. `DG-WF-PROJECT-001`의 Files 결과와 교차한다. 현재 P0 화면에는 DataGrip 복제 전용 화면 ID가 없다.

### `DG-WF-CLOUD-DISCOVERY-001` · P1

`DG-012`는 **이미 선택한 DB 공급자의 인증·연결**을 다룬다. 공식 Clouds 경로는 Database Explorer의 **New > Data Source from Cloud Provider**에서 클라우드 **계정**에 연결하고, Configuration의 Test Connection → Next: Select Databases → 검색·새로고침·선택 → Create Data Source로 DB 연결 설정을 자동 채운다. AWS·GCP·Azure별 조건과 Azure 플러그인 조건을 구별한다. [Clouds](https://www.jetbrains.com/help/datagrip/2026.3/clouds.html), [Data Sources and Drivers dialog](https://www.jetbrains.com/help/datagrip/2026.3/data-sources-and-drivers-dialog.html).

일곱 관문: Explorer New > Cloud Provider / 지원 계정·권한·플러그인·리전 / Clouds Configuration·Databases / 계정·검색·DB 선택·취소 / 계정·목록·생성 실패 / 선택 DB의 일반 데이터 소스 생성과 필드 자동 입력 / 계정 및 생성 소스 재열기. `DG-WF-DATASOURCES-001`의 일반 연결 저장, `P0-SCREEN-014`의 Explorer 진입과 교차한다.

### `DG-WF-DATA-SOURCE-TEMPLATES-001` · P1

`DG-015`의 Duplicate·XML/ZIP 교환은 계정에 저장하는 **Data Source Templates**와 다르다. 공식 경로는 Backup and Sync 사용 가능 여부, **Save as Template**의 이름 창, 다른 로그인 설치 환경의 **Create Data Source**다. General·Advanced 설정을 옮기되 User/Password를 제외하고 URL 속 자격 정보는 확인해야 한다. Rocketbrain은 독립 앱이므로 계정 간 재사용은 자체 메커니즘의 실제 동작으로 판정해야 한다. [Data source templates](https://www.jetbrains.com/help/datagrip/2026.3/data-source-templates.html), [Data Sources and Drivers dialog](https://www.jetbrains.com/help/datagrip/2026.3/data-sources-and-drivers-dialog.html).

일곱 관문: Explorer/Data Sources의 Save·Templates / 동기화 기능·계정 상태 / 이름 창·템플릿 목록·Create Data Source / 이름 수정·취소·템플릿 선택 / 동기화 실패·URL 내 자격 경고 / 별도 설치에서 비밀 제외 설정 재사용·Test Connection / 재로그인·재시작 뒤 목록과 비밀 제외. `DG-015`, `DG-WF-DATASOURCES-001`과 교차하며 둘로 대체하지 않는다.

### `DG-WF-DDL-MAPPING-001` · P1

`DG-084`는 DDL 파일의 가상 소스, `DG-085`는 스키마의 일회성 DDL 덤프, `DG-083`은 변경 스크립트 실행이다. 공식 **DDL Mappings**는 일반 데이터 소스와 DDL 소스를 **지속적으로 연결**하고 대상 스키마 범위를 지정한다. 이후 DB → DDL 갱신·VCS 반영과 DDL → DB Migration 검토가 이어진다. [Databases in the Version Control System](https://www.jetbrains.com/help/datagrip/2026.3/databases-in-the-version-control-system.html), [Data Sources and Drivers dialog](https://www.jetbrains.com/help/datagrip/2026.3/data-sources-and-drivers-dialog.html).

일곱 관문: File > Data Sources > DDL Mappings 또는 Explorer 문맥 메뉴 / 일반·DDL 소스와 범위·Git 상태 / 매핑 이름·양쪽 소스·Scope·Dump DDL·Migration / 범위 변경·Later·취소·스크립트 수정 / 대상 없음·DDL 불일치·부분 적용 / 양방향 갱신과 변경 파일·DB 객체 일치 / 매핑·범위·파일·Git 상태 재열기. `P0-SCREEN-014`의 Explorer 진입과 `DG-083`의 Migration 실행 결과를 교차 확인한다.

## 중복으로 추가하지 않을 항목

- 첫 실행 설정 가져오기는 `BOTH-WF-FIRST-RUN-001`, Settings/Plugins 화면은 `P0-SCREEN-006`과 `DG-NEW-PLUGIN-MANAGEMENT`, 메뉴·툴바 편집은 `IDEA-OFFICIAL-GAP-118`과 `DG-NEW-MENU-TOOLBAR-CUSTOM`에 이미 있다. [IntelliJ 새 프로젝트](https://www.jetbrains.com/help/idea/2026.3/new-project-wizard.html), [DataGrip 메뉴·툴바](https://www.jetbrains.com/help/datagrip/2026.3/customize-actions-menus-and-toolbars.html).
- Data Sources and Drivers의 **Problems** 목록은 중앙 창 `DG-WF-DATASOURCES-001`의 팝업·오류 결과에 병합할 작은 보완이다. 일곱 관문을 가진 새 독립 흐름으로 세지 않는다. [Data Sources and Drivers dialog](https://www.jetbrains.com/help/datagrip/2026.3/data-sources-and-drivers-dialog.html).
- 이 제안은 공식 문서에서 구분되는 경로를 확인한 결과다. 실물 화면 비교·원본 조작·동일 조건 Rocketbrain 검증은 각 관문의 별도 증거가 생길 때만 상태를 올린다.
