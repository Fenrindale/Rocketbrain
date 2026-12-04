# P0 화면 계약 6: 프로젝트 진입과 데이터 소스 설정

2026-12-03. 이 문서는 기존 25개 화면 계약에서 빠졌던 다섯 화면을 추가한다. 아래 문장은 IntelliJ IDEA·DataGrip 2026.3 공식 도움말에 근거한 **수용 요구사항**이다. `D`는 공식 문서, `S`는 Rocketbrain 소스, `O`는 원본 설치본 입력, `I`는 Rocketbrain 설치본 입력을 뜻한다. 화면 계약이 어떤 작업 흐름과 연결되어 있어도 그 흐름의 전체 관문을 완료했다는 뜻은 아니다. 원본 IntelliJ의 단일 POM 신뢰 창과 원본 DataGrip의 PostgreSQL 설정 창·공급자 메뉴는 제한적으로 관찰했지만, 아래 다섯 화면의 양쪽 동일 조건 완주 관문은 0개다. 사설 서버 주소·토큰·소스는 기록하지 않는다.

## 1. IntelliJ 프로젝트 열기·기존 소스 가져오기와 모델 선택 창

`D`: [프로젝트 가져오기](https://www.jetbrains.com/help/idea/2026.3/import-project-or-module-wizard.html)는 Home/Open·File/Open에서 로컬 폴더를 열고, 여러 구성이 탐지되면 모델을 선택한다. `Project from Existing Sources`는 외부 Maven·Gradle·Eclipse 모델과 기존 소스에서 새 프로젝트 생성으로 갈라진다. 후자는 이름·위치·형식·소스 루트·라이브러리·모듈·SDK·프레임워크를 순서대로 다룬다. `S`: `src/java/project-import-vscode.js`, `src/java/project-import.js`, `desktop/workbench/rocketbrainTitlebar.ts`에 제한된 진입과 모델 검토 소스가 있다. `O`: 단일 POM 신뢰 창과 복수 모델 후보 화면의 제한적 촬영은 [기존 관찰](idea-import-model-choice-observation-20261203.md)에 있다. `I`: 일부 격리 설치에서 폴더 열기·Java 가져오기 검토 진입을 확인했으나 이 화면 계약 전체를 대조하지 않았다.

| 관문 | 같은 조건에서 기록할 결과 |
| --- | --- |
| 진입 | 빈 Home Open·File > Open과 File > New > Project from Existing Sources, 이미 열린 프로젝트의 창 선택에서 각 분기의 첫 화면을 연다. |
| 활성 조건 | 일반 폴더·단일 POM·Gradle·Eclipse+Gradle 복수 모델·기존 비표준 소스와 SDK 유무를 분리한다. |
| 팝업/배치 | 파일 선택기, 모델 후보 선택 창, external model/create from sources 분기, 소스 루트·라이브러리·모듈·SDK 단계의 순서와 버튼·초점을 기록한다. |
| 입력·취소 | 모델 변경·OK·뒤로·각 단계 취소, 동일 경로 `.idea` 덮어쓰기 확인, SDK 추가·프로젝트 창 선택을 시험한다. |
| 오류 | 손상된 빌드 파일·모델 충돌·SDK 없음·읽기 전용 경로·동기화 실패에서 오류와 기존 프로젝트·소스 보존을 확인한다. |
| 성공 | 선택한 모델 또는 사용자 지정 루트에 맞는 Project·Maven/Gradle 트리, 모듈·의존성·언어 수준과 편집기 탐색 준비를 확인한다. |
| 재시작 | 프로젝트를 재열어 선택 모델·루트·SDK·최근 프로젝트·창 분기의 복원 범위를 확인한다. |

## 2. IntelliJ New Project 마법사

`D`: [새 프로젝트 만들기](https://www.jetbrains.com/help/idea/2026.3/new-project-wizard.html)는 Home New > Project, File > New Project, 프로젝트 위젯에서 언어·빌드 시스템·JDK·Git·샘플 코드 또는 Empty/프레임워크 템플릿을 고른다. `S`: `src/java/new-project-vscode.js`, `src/java/new-project-core.js`, `desktop/workbench/rocketbrainTitlebar.ts`에 일부 생성 소스가 있다. 이번 문서는 원본 마법사의 내부 입력이나 Rocketbrain 설치본 결과를 새로 확인하지 않았다.

| 관문 | 같은 조건에서 기록할 결과 |
| --- | --- |
| 진입 | 빈 Home New > Project, File > New Project, 열린 창의 프로젝트 위젯에서 같은 마법사에 들어간다. |
| 활성 조건 | Empty·Java, IntelliJ builder·Maven·Gradle, JDK 없음/설치됨, Git 선택, Spring Boot 등 설치된 프레임워크 템플릿을 구분한다. |
| 팝업/배치 | 왼쪽 언어·템플릿 목록, 이름·위치·빌드 시스템·Groovy/Kotlin DSL·JDK 선택/다운로드·Git·샘플 코드와 Create/Cancel의 위치를 기록한다. |
| 입력·취소 | 템플릿·이름·위치·JDK·빌드 시스템을 변경하고 다운로드·생성 전 취소, 잘못된 위치 수정과 새 창 선택을 시험한다. |
| 오류 | 기존 디렉터리 충돌·JDK 다운로드 실패·템플릿 서비스 오류·빌드 도구 초기화 실패의 메시지와 잔여 파일을 확인한다. |
| 성공 | 선택한 템플릿의 실제 파일, 빌드 모델·JDK·Git 루트·Project 트리와 첫 실행 가능한 구성을 확인한다. |
| 재시작 | 생성 프로젝트와 최근 프로젝트, 새 프로젝트 기본 설정·JDK·창 배치가 재열기 뒤 유지되는 범위를 확인한다. |

## 3. IntelliJ 프로젝트 신뢰·Safe Mode 확인 창

`D`: [프로젝트 보안](https://www.jetbrains.com/help/idea/2026.3/project-security.html)은 처음 열거나 복제한 프로젝트에 `Preview in Safe Mode`, `Trust Project`, `Don't Open`을 제공한다. Safe Mode에서는 빌드 가져오기·스크립트·VCS·DB 연결이 제한되며 신뢰 승격 경로가 있다. `S`: `src/java/project-import-vscode.js`와 `desktop/workbench/rocketbrainTitlebar.ts`에 신뢰 상태를 다루는 소스가 있다. `O`: [Craft CLI 입력 관찰](idea-trust-cli-input-observation-20261203.md)은 단일 POM의 Esc·신뢰·Safe Mode를 제한적으로 기록했다. 이 증거만으로 복제·외부 모델·재시작까지 완료 판정하지 않는다.

| 관문 | 같은 조건에서 기록할 결과 |
| --- | --- |
| 진입 | 로컬 Open·외부 모델·기존 소스·Clone에서 신뢰 판단이 필요한 경우의 정확한 창 순서를 확인한다. |
| 활성 조건 | 새/기존 신뢰 경로, 신뢰 위치, 빌드 스크립트·Git·DB 연결 유무와 모드별 허용 상태를 구분한다. |
| 팝업/배치 | 세 결정 버튼, 폴더 전체 신뢰 체크, 경고·경로·Windows Defender 선택, Safe Mode 배너와 나중에 Trust Project 위치를 기록한다. |
| 입력·취소 | Don't Open·Escape, Safe Mode, Trust Project, 폴더 전체 신뢰와 Safe Mode에서의 신뢰 승격을 각각 시험한다. |
| 오류 | 접근 불가 경로·동기화 실패·취소 뒤 임시 파일과 기존 창, Safe Mode에서 차단된 실행·VCS·DB 시도의 안내를 확인한다. |
| 성공 | 신뢰 시 빌드 모델·플러그인·의존성이 초기화되고 Safe Mode에서는 소스 열람만 허용되는지 확인한다. |
| 재시작 | 신뢰 위치·프로젝트 결정·Safe Mode 상태와 선택 경고가 재열기 뒤 어떻게 적용되는지 확인한다. |

## 4. IntelliJ Clone Repository와 GitHub Enterprise 계정 창

`D`: [Git 복제](https://www.jetbrains.com/help/idea/2026.3/set-up-a-git-repository.html)는 Home·Git·VCS·File 메뉴에서 URL 또는 호스팅 서비스 목록을 선택하고 대상·shallow clone·열기·신뢰·모델 선택으로 잇는다. [GitHub Enterprise 계정](https://www.jetbrains.com/help/idea/2026.3/set-up-a-github-account.html)은 Settings > Version Control > GitHub의 서버 URL·토큰 입력 분기를 별도로 제공한다. `S`: `src/git/clone-vscode.js`, `src/git/clone-auth.js`, `src/java/project-import-vscode.js`에 직접 URL과 계정 소스가 있다. `I`: 0.37.0의 로컬 원격 복제·폴더 열기는 관찰됐지만 Enterprise 계정 로그인·실제 원격 복제의 증거가 아니다. 개인 자격 정보는 화면 캡처와 공개 원장에 기록하지 않는다.

| 관문 | 같은 조건에서 기록할 결과 |
| --- | --- |
| 진입 | Home Clone Repository, Git > Clone, VCS > Get from Version Control, File > New > Project from Version Control과 Settings > Version Control > GitHub 계정 추가를 연다. |
| 활성 조건 | 직접 HTTPS/SSH URL·GitHub Enterprise Cloud/Server·로그인 전후·토큰 만료·Git 미설치·기존 대상 디렉터리와 submodule 유무를 구분한다. |
| 팝업/배치 | Clone의 URL/호스팅 목록·대상·shallow 깊이·Clone/Cancel, Enterprise의 서버 URL·토큰·Generate·Add Account, 복제 후 Yes·신뢰·모델 선택의 순서를 기록한다. |
| 입력·취소 | 계정/URL/경로·shallow 값을 바꾸고 로그인 취소·복제 취소·열기 거부·신뢰 취소를 각각 시험한다. |
| 오류 | 인증·토큰 권한·TLS·서버 주소·대상 충돌·Git·submodule·빌드 모델 실패에서 재시도 위치와 기존 프로젝트·부분 복제 파일을 확인한다. |
| 성공 | 복제 루트·submodule·원격·Git 매핑과 선택 모델·모듈·JDK가 같은 프로젝트에서 열리고 소스 탐색으로 이어지는지 확인한다. |
| 재시작 | 계정·최근 URL/프로젝트·Git 루트·신뢰·선택 모델이 앱 재열기 뒤 보존되는 범위를 확인한다. |

## 5. DataGrip Data Sources and Drivers 중앙 창

`D`: [중앙 창](https://www.jetbrains.com/help/datagrip/2026.3/data-sources-and-drivers-dialog.html)은 Explorer Add·Properties와 File > Data Sources에서 열린다. 왼쪽 Data Sources/Drivers 목록·도구막대, 오른쪽 General·Options·SSH/SSL·Schemas·Advanced와 공급자별 General 입력, Test Connection·Apply·OK·Cancel, 비밀번호 보관 선택을 구분한다. [JDBC 드라이버](https://www.jetbrains.com/help/datagrip/2026.3/jdbc-drivers.html)는 Drivers 탭의 버전 선택, Custom JARs, Class, Roll back Changes와 Apply를 설명한다. [기본 지원 DB](https://www.jetbrains.com/help/datagrip/2026.3/other-databases.html)는 사용자 드라이버 생성·Native Library Path와 데이터 소스 생성 분기를 설명한다. `S`: `src/db/data-source-dialog-session.js`, `src/db/database-explorer-tree.js`, `desktop/workbench/rocketbrainTitlebar.ts`에 공통 창과 제한적 어댑터가 있다. `O`: [PostgreSQL 창·공급자 메뉴 제한 관찰](datagrip-postgresql-data-source-dialog-observation-20261203.md)은 첫 진입과 닫기만 기록한다. 다른 공급자의 화면과 Test/Apply는 원본에서 아직 확인하지 않았다.

| 관문 | 같은 조건에서 기록할 결과 |
| --- | --- |
| 진입 | 빈 Home 빠른 공급자·All Data Sources, Explorer Add/Properties, File > Data Sources와 Ctrl+Alt+Shift+S에서 중앙 창을 열고 Data Sources·Drivers 탭을 각각 확인한다. 기존 소스의 Driver 링크에서 Go to Driver도 연다. |
| 활성 조건 | 새/기존·프로젝트/전역 소스, 기본/사용자 드라이버, 내려받은/누락된 JAR, 유효/잘못된 Class·버전·Native Library Path, 연결 상태와 신뢰를 구분한다. |
| 팝업/배치 | 왼쪽 Data Sources/Drivers·Project Data Sources·Problems, 오른쪽 General·Advanced·Driver Files·Class·버전 목록, Custom JARs·Native Library Path 파일 선택, Roll back Changes 및 하단 Test/OK/Cancel/Apply 위치를 기록한다. |
| 입력·취소 | 공급자·드라이버·연결 방식·Host/Port/URL·인증·비밀번호·SSH/TLS·스키마 외에 사용자 드라이버 생성, JAR 추가/제거, 추가 라이브러리·Class·버전 변경을 시험한다. 적용 전 Roll back Changes·Cancel·Escape와 적용 후 재열기를 구분한다. |
| 오류 | 드라이버 부재·손상/불일치 JAR·잘못된 Class·Native Library Path·URL/인증/TLS·서버 거부에서 Driver Files/Problems의 피드백과 실패 뒤 기존 드라이버·소스 설정 및 미적용 초안 보존을 확인한다. |
| 성공 | 사용자 드라이버의 JAR·추가 라이브러리·Class·버전과 Apply/OK 저장 범위를 확인한 뒤 Test Connection·Explorer·콘솔이 선택한 드라이버/소스를 사용하는지 확인한다. |
| 재시작 | 프로젝트/전역 소스, 사용자 드라이버의 JAR·Class·버전·Native Library Path, 비밀번호 정책·선택 스키마·Explorer 표시가 앱 재열기 뒤 유지되고 취소한 초안은 남지 않는지 확인한다. |

## 집계와 남은 범위

다섯 화면의 35개 관문을 추가해 선택된 P0 화면 계약은 **30개·210관문**이다. 이는 전체 제품 화면 수가 아니다. 이번 다섯 화면의 원본·Rocketbrain 동일 조건 완주 관문은 **0/35**이고, 전체 완료 관문도 **0/210**이다. 두 제품에 걸친 전체 화면 관찰은 계속 필요하다.

DataGrip 공급자 51종×4단계의 204칸은 **기능 적용성** 표다. 이 표의 연결 칸은 공급자 목록 등재 여부만 기록하므로, 공급자별 Driver·Connection type·URL·인증·SSH/TLS·오류·재시작의 일곱 관문 계약을 대체하지 않는다. 현재 66칸은 적용성도 미확정이다. 51종 각각의 설정 화면과 연결 결과를 원본에서 관찰해 별도 상세 계약으로 채우는 작업이 남아 있다.
