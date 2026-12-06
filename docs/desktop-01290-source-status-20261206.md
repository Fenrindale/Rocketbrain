# Desktop 0.129.0 소스 상태

2026-12-06. 내장 확장 0.280.0 소스 후보. Project 도구창의 `External Libraries`와 `Packages > Libraries`에서 가져온 JAR 또는 클래스 디렉터리의 항목을 여는 경로를 연결했다. 선택한 JAR의 `.class`는 JDT가 반환한 `jdt://contents/` 문서와 원본 바이너리 경로를 대조한 뒤 연다. 소스 첨부가 없으면 JDT의 읽기 전용 디컴파일 문서를 사용한다. 같은 클래스가 여러 JAR에 있어도 선택한 JAR의 파일 식별값과 일치하는 문서만 열며, 변경된 JAR의 오래된 노드는 거부한다. 클래스 디렉터리의 `.java`와 같은 이름의 `.java`가 있는 `.class`는 실제 소스 파일을 연다. [경로와 제한](project-library-entry-open-source-129.md)

클래스·패키지 이름이 `_Helper`처럼 밑줄로 시작하는 경우를 수용했다. `Open in Right Split`은 현재 선택되어 있던 다른 파일 대신 **우클릭한 라이브러리 노드**를 열고 오른쪽 분할 영역을 요청한다. JDT가 찾지 못한 JAR 클래스, 소스가 없는 클래스 디렉터리 `.class`, `package-info`·`module-info`, JAR 이외 ZIP의 바이너리 항목은 여전히 열지 않는다.

[Maven Importing의 독립 `JDK for importer`](idea-maven-importer-jdk-architecture-129.md)는 현재 아키텍처에서 구현되지 않았다. 언어 서버 JDK 또는 Maven Runner JRE를 바꾸는 현 경로를 가져오기 전용 JDK로 표시하지 않는다. 별도 Maven 모델 프로세스의 결과를 JDT 프로젝트 모델에 연결하고 실제 클래스패스·선언 이동까지 검증해야 한다.

라이브러리 열기 집중 시험은 **34 통과·1 건너뜀**, 로컬 Eclipse JDT LS 1.63.0/JDK 25 통합 시험은 **2/2**, Workbench 회귀는 **336/336** 통과했다. 이전 0.128.0 후보의 공개 GitHub CI는 **10/10** 통과했다. 이번 소스 작업에서 원본 IDEA 또는 Rocketbrain 설치본의 클릭·Enter·Shift+Enter, 탭 위치·분할·닫기, 같은 입력을 검사하지 않았다. Windows 잠금 해제 **완료 통지 후** [0.129 동일 입력 계획](ui-paired-next-input-plan-129.md)에 따라 Craft Anything CLI로 비교한다.

원본·설치본 동일 입력 수락은 P0 화면 **0/322**, 공급자 **0/357**, 선정 키맵 **0/400**, 별도 팝업 **0/14**, Data Editor 후보 **0/238**으로 유지한다. 기존 216행 분류 **구현 182·부분 16·미구현 6·호스트 제공 12**도 유지하며 제품 동등성 점수가 아니다. 0.129 격리 설치 파일·내장 번들의 해시는 확인했으나 설치본 UI와 실제 MySQL/MariaDB 서버 입력은 아직 검증 근거가 아니다.

VSIX 41개 파일과 [0.129 격리 설치 후보](desktop-01290-package-candidate-20261206.md)의 설치 파일·내장 번들 해시가 일치했다. 등록 앱 0.59.0은 그대로다.
