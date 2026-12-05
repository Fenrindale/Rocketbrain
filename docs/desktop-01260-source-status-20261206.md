# Desktop 0.126.0 소스 상태

2026-12-06. 내장 확장 0.277.0. [IntelliJ IDEA 2026.3 Git 설정](https://www.jetbrains.com/help/idea/2026.3/settings-version-control-git.html)에 따라 `Version Control > Git`의 실행 파일 경로 입력·Browse·Test와 Clone 경로를 연결했다. WSL 경로는 같은 배포판의 대상 폴더에서 `wsl.exe`로 실행하도록 제한한다. Test 도중 경로가 바뀌면 오래된 결과를 표시하지 않는다. 프로젝트별 Git 설정, 다른 Git 명령 전체, 실제 WSL 복제와 원본·설치본 동일 입력은 별도다. [구현 범위](idea-git-executable-source-126.md)

[Maven Runner JRE](idea-maven-runner-jre-source-126.md)는 Java Projects의 Maven 목표 실행 JVM·`JAVA_HOME` 선택에 연결했다. 공식 IntelliJ의 **Maven importer JDK**는 다른 설정이고 현재 가져오기 엔진에 별도 JVM 계약이 없어 아직 구현하지 않았다. 원본 화면과 설치본의 JRE 선택·실행 결과는 비교 전이다.

[DataGrip Data Editor 설정](https://www.jetbrains.com/help/datagrip/2026.3/settings-tools-database-data-views.html) 중 SQL 편집기 내부 결과의 기본 페이지 표시와 테이블·질의 결과 네 위치를 연결했다. 질의 페이지는 이미 캡처한 행만 이동하며 서버에서 다음 행을 가져오지 않는다. 단일 셀의 [즉시 제출 설정](datagrip-immediate-submit-source-126.md)은 기본 꺼짐이며 기존 초안이 없을 때만 사용한다. 수동 Tx에서는 제출 후 별도 커밋이 필요하고, 충돌 뒤 초안을 버린 다음 편집에서 제출을 재개한다. 다른 편집 작업과 원본 전체 동작의 동등성은 남아 있다. [페이지 범위](datagrip-query-result-paging-source-126.md)

Data Editor and Viewer 공식 설정 34행의 소스 판정은 제한된 설정·동작 9, 관련 동작 4, 검토 경로에서 대응 미발견 21이다. [셀 빠른 작업 팝업](datagrip-cell-quick-toolbar-source-127.md)은 셀 옆에서 관련 행·HTTP(S) URL·로컬 파일 URI 작업과 More 설정 진입을 제공한다. 신뢰되지 않은 작업 공간에서는 링크 버튼을 숨긴다. 원본·설치본 동일 입력 수락은 후보 **0/238**, 정식 P0 화면 **0/322**다. 기존 216행의 과거 범위 표시는 구현 182·부분 16·미구현 6·호스트 제공 12이며 제품 동등성 점수가 아니다. 공급자 연결 **0/357**, 선정 키맵 **0/400**, 별도 팝업 **0/14**도 동일 입력 수락이 없다.

[IntelliJ 공식 도움말 원장](idea-official-body-digest-backfill-133.md)은 1,275개 URL 모두 본문 검토 기록과 현재 본문 해시·크기 근거를 갖췄다. [DataGrip 첫 25개](datagrip-official-body-addendum-126.md), [다음 25개](datagrip-official-body-addendum-127.md), [나머지 25개](datagrip-official-body-reconciliation-128.md)의 본문을 다시 확인했다. 75개 URL 모두 더 넓은 정식 워크플로 원장에 이미 연결돼 있고 신규 계약·URL은 0개다. 후속 조사에서 기존 계약의 수락 조건을 세분화할 분기 8개를 기록했다. 이 문서 근거는 실제 설치본 화면 관찰이 아니다.

[등록본 Ctrl+클릭 소스 감사](java-ctrl-click-source-audit-126.md)에서 0.59.0 설치 시각이 Java Ctrl 제스처 보정 커밋보다 앞선 것을 확인했다. 현재 소스의 관련 헤드리스 검사 27개는 통과했지만 모든 클릭이 실패한 실제 원인은 입력 재현 전까지 확정할 수 없다. [Maven 가져오기 전용 JDK 조사](idea-maven-importer-jdk-gap-127.md)는 Runner JRE와 독립된 가져오기 JVM 계약의 부재를 확인했다. [View Options 대조](view-options-flow-gap-128.md)는 Project 하위 메뉴와 Database Explorer 툴바 메뉴의 구조 차이를 소스에서 확인했다. [0.126 격리 설치 후보](desktop-01260-package-candidate-20261206.md)의 VSIX·Workbench·확장·결과 UI 해시가 소스와 일치한다.

전체 오프라인 시험은 **4,018건 중 3,696건 통과, 322건 조건부 건너뜀, 0건 실패**다. 앞서 실패한 DataGrip TODO 설정 시험 2건도 재검사에서 통과했다. 로그는 `D:\Rocketbrain-CodeOSS\artifacts\desktop-01260-source-20261206\offline-tests-after-fix.log` (SHA-256 `97a73a4dddb86bd84c35de2337196f8c10632dec4623f53c73be592b78191c70`)에 있다. 이번 후보의 실제 MySQL/MariaDB 접속과 원본·설치본 같은 입력 검사는 진행하지 않았다.

Windows 잠금 해제 **완료 통지 후** [동일 입력 계획](ui-paired-next-input-plan-126.md)과 Craft Anything CLI 절차로 등록 Rocketbrain 0.59.0의 Ctrl+클릭 실패, 원본 IntelliJ·DataGrip, 0.126 격리 후보를 직접 대조한다. 현재 이 라운드의 원본·설치본 새 입력 관찰은 0건이다.
