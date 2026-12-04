# IntelliJ 프로젝트 가져오기에서 Ctrl+클릭까지: 사용자 여정 검수표

2026-12-03. 이 표는 기존 [요구사항 원장](requirements-coverage-ledger-20261202.md)의 기능 수에 더하지 않는 **연결 검수**다. 사용자가 보고한 GitHub Enterprise 가져오기 실패와 모든 Java Ctrl+클릭 실패를 하나의 연속 흐름에서 재현하기 위해 작성했다. 원본 화면 일부를 본 기록, 공식 도움말, Rocketbrain 소스, 양측 설치본의 동일 조건 결과를 별도로 취급한다.

## 기준과 현재 증거

- IntelliJ IDEA 2026.3 공식 [Git 복제](https://www.jetbrains.com/help/idea/set-up-a-git-repository.html), [GitHub Enterprise 계정](https://www.jetbrains.com/help/idea/set-up-a-github-account.html), [프로젝트 가져오기](https://www.jetbrains.com/help/idea/import-project-or-module-wizard.html), [프로젝트 신뢰](https://www.jetbrains.com/help/idea/project-security.html), [소스 탐색](https://www.jetbrains.com/help/idea/navigating-through-the-source-code.html)을 작업 결과의 문서 기준으로 삼았다. 이 문서들은 화면을 실제로 누른 기록이 아니다.
- 원본 IntelliJ에서는 Home의 Clone, Repository URL 및 GitHub Enterprise 탭과 취소를 일부 관찰했다. 별도 Maven 표본의 `Target.compute` Ctrl+호버, Ctrl+클릭, 뒤로 이동도 관찰했다. [Clone 관찰](idea-functional-inventory-20261202.md), [Ctrl+클릭 관찰](idea-ctrl-click-observation-20261202.md). **Enterprise Clone에서 Java 탐색까지의 연속 실행은 관찰하지 않았다.**
- Rocketbrain 소스에는 [Clone 화면과 백엔드](clone-import-source-round-20261202.md), [직접 URL 경로](enterprise-import-direct-url-round-20261202.md), [로컬 Open](java-open-project-source-round-20261202.md), [Java 정의 공급자 진단](java-navigation-activation-audit-20261202.md)이 있다. 대형 Enterprise 작업 사본에서 JDT가 메서드 선언 위치 1개를 돌려준 [엔진 검사](enterprise-large-jdt-validation-20261203.md)는 설치본의 Ctrl+호버·클릭 결과가 아니다.
- 아래 12개 분기 중 **양쪽 설치본에서 같은 입력과 결과를 비교한 분기 0개**다. Rocketbrain 새 설치본이 제대로 시작하고 Java 확장이 활성화되는지부터 확인해야 한다.

## 12개 필수 분기

각 분기에서 원본과 Rocketbrain에 같은 종류의 프로젝트·상태를 준비한다. 각 제품의 실제 진입 위치와 활성 상태, 화면 또는 팝업, 입력·취소, 오류, 성공, 재시작 결과를 기존 원장의 일곱 관문으로 기록한다. 오류가 나면 어느 단계에서 발생했는지 남기고 다음 단계를 성공으로 간주하지 않는다.

| 번호 | 직접 실행할 분기 | 확인할 화면과 결과 | 현재 빠진 증거 또는 소스 범위 |
| --- | --- | --- | --- |
| J01 | 빈 Home의 `Clone Repository`, 열린 프로젝트의 File > New > Project from Version Control 및 Git/VCS > Clone을 각각 연다. | 동일한 Clone 화면이 열리고 현재 창·프로젝트 상태에 따른 메뉴 활성 조건이 맞는다. Esc/Cancel은 원위치로 돌아간다. | 원본 Home/Clone 일부만 관찰. Rocketbrain은 소스 연결과 DOM 테스트만 있음. |
| J02 | Repository URL로 읽기 가능한 HTTPS 저장소를 대상 폴더에 복제하고 shallow clone을 켰다 끈다. | URL·대상 자동 채움, 대상 충돌·취소·Git 오류, 복제 진행, 완료 확인, Git 루트 및 서브모듈을 비교한다. | 원본은 합성 URL 입력과 Cancel까지만 관찰. 두 설치본의 실제 복제 결과 없음. |
| J03 | GitHub Enterprise 탭에 서버를 지정하고 계정을 추가·선택한다. 토큰 없이 제출, 만료·권한 부족, 취소를 각각 시도한다. | Server/Token/Generate/Log In, 계정 목록, 저장소 목록, 오류 메시지 및 재열기 후 계정 상태를 비교한다. 비밀값은 기록하지 않는다. | 원본은 입력 화면 일부만 관찰. Rocketbrain 토큰 저장·조회는 소스 테스트만 있음. |
| J04 | Enterprise 서버의 직접 HTTPS URL을 기존 Git 자격 증명 관리자와 SSH URL/키로 각각 복제한다. 계정 API 목록을 쓰는 경로와 구분한다. | 계정 미등록 상태에서도 직접 URL 경로가 열리는지, Git 인증 오류·URL과 서버 불일치·대상 충돌을 정확히 구분하는지 확인한다. | Rocketbrain 직접 URL 경로는 소스에서 추가됨. 두 설치본의 실제 인증·복제 없음. |
| J05 | 복제 성공 뒤 `Open` 승인·거절, 현재 창·새 창·취소를 시험한다. | Clone 결과가 프로젝트 열기와 이어지고 창 전환 뒤에도 대상 경로와 다음 단계가 유지된다. 복제만 남기고 열지 않은 경우도 확인한다. | Rocketbrain은 상태 보존 코드 테스트가 있으나 설치본의 창 전환은 미확인. |
| J06 | 미신뢰 프로젝트에서 `Trust Project`, `Preview in Safe Mode`, `Don't Open`을 각각 고른다. | Safe Mode에서는 소스 열람은 가능하되 Maven/Gradle 가져오기·빌드 스크립트·VCS·DB 연결이 제한되고, 나중에 신뢰하면 분석이 이어진다. 상위 폴더 신뢰 선택과 재열기도 확인한다. | 공식 문서 기준. 양쪽 설치본에서 각 선택의 실행 차단과 재개를 비교하지 않음. |
| J07 | 로컬 Home `Open`/File > Open으로 폴더, `pom.xml`, `build.gradle(.kts)`, 일반 폴더를 각각 선택한다. | 파일 열기와 프로젝트 열기를 구별하고, 다중 구성 후보가 있으면 실제 선택 모델로 의존성·모듈이 로드된다. 취소 시 기존 창을 유지한다. | Rocketbrain 소스는 네 선택을 분기하나 실제 대화창과 로드 결과의 양측 비교 없음. |
| J08 | File > New > Project from Existing Sources에서 외부 모델과 일반 소스를 각각 가져온다. | Eclipse/Maven/Gradle 모델 선택과 일반 소스의 이름·위치·소스 루트·라이브러리·모듈·SDK 단계, 뒤로·취소·충돌 및 생성 결과를 확인한다. | 2026-12-05 소스 재검토: Rocketbrain에는 외부 모델 분기와 일반 소스의 이름·소스 루트·로컬 JAR·물리 모듈·SDK·빈 프레임워크 페이지 및 Create 경로가 있다. 임의 루트·라이브러리 Merge/Split·실제 프레임워크 선택, 원본 화면과 설치본의 동일 입력 결과는 남아 있어 **소스 부분 구현**이다. |
| J09 | 복수 빌드 모델·다중 모듈·동적 Gradle 설정이 있는 대형 프로젝트를 처음 가져오고 실패 후 재시도한다. | JDK/Gradle JVM, 모델 선택, 진행·취소·오류, Project와 Maven/Gradle 트리의 컴포넌트·소스 루트, 재시작 후 상태를 확인한다. | 실제 Enterprise 사본의 JDT 15개 프로젝트·44개 소스 루트는 엔진 결과만 입증한다. 설치본의 처음부터 끝까지 이어지는 화면 결과 없음. |
| J10 | `Caller`의 같은 파일·다른 파일·다른 모듈 메서드 호출에서 Ctrl을 누른 채 호버하고 클릭한다. Ctrl+B도 같은 기호에 실행한다. | 호버 링크와 선언 미리보기, 클릭 시 새/기존 탭과 선언 이름의 선택·캐럿, Ctrl+Alt+Left/Right의 이동 이력을 비교한다. | 원본은 단일 Maven 메서드에서 일부 확인. Rocketbrain JDT 응답과 설치본 입력은 연결 검증 안 됨. |
| J11 | 오버로드, 인터페이스 구현, 상위 메서드, 라이브러리 소스 및 소스 없는 바이너리를 탐색한다. | Ctrl+B·Ctrl+Shift+B·Ctrl+Alt+B·Ctrl+U와 gutter 후보 목록, 다중 후보 선택·Esc, 소스 연결/불가 표시가 실제 대상과 맞는다. | [IDEA-015](idea-baseline-detailed-contracts-20261202.json)의 요구이나 같은 조건의 양측 설치본 결과 0건. |
| J12 | 미해결 기호, 분석 진행 중, JDT 종료, Gradle 재동기화 및 소스 수정 뒤 Ctrl+호버·클릭을 다시 실행한다. | 클릭 입력 자체가 도착하는지, 정의 요청이 JDT로 전달됐는지, 빈 결과·오류를 구분한다. 잘못된 곳으로 이동하지 않고 준비/재시도 상태를 보인 뒤 복구한다. | Rocketbrain은 요청 단계별 횟수를 출력하도록 연결했으나 사용자의 실패 세션에서 클릭 입력·정의 요청 로그를 확인하지 못했다. |

## 설치본 검수 판정 순서

1. Rocketbrain을 격리 프로필로 시작해 확장 활성화와 Java 엔진 상태를 확인한다. 활성화 실패는 J01~J12 중 관련 화면의 선행 실패로 기록한다. 시작 오류가 있는 상태에서 기능을 통과 처리하지 않는다.
2. J01~J09는 원본과 Rocketbrain에 같은 종류의 별도 시험 저장소를 사용한다. Enterprise 대형 사본은 공개 저장소 밖에서 관리하고, 서버 주소·토큰·회사 소스·원시 로그를 공개 문서에 기록하지 않는다.
3. J10~J12는 동일한 Java 호출 위치를 고정하고 **호버 링크 → 클릭 입력 → 정의 요청 → 결과 탭/줄 → 뒤로 이동**을 한 세션에서 기록한다. 엔진 단독 성공이나 단축키 명령 존재는 클릭 성공으로 세지 않는다.
4. UI가 잠겨 있거나 원본 프로세스가 없으면 해당 관문을 `not-observed`로 남긴다. 공식 문서와 소스 검사만으로 `pairedSameConditions: observed`를 채우지 않는다.

현재 우선순위는 **시작 오류 제거 → J10의 단일 메서드 클릭 재현 → J04 Enterprise 직접 URL부터 J09 첫 분석까지의 연속 검증 → J08/J11/J12의 남은 화면과 경계 조건 구현**이다.
