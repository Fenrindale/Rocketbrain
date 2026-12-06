# Desktop 0.125.0 소스 상태

2026-12-06. 내장 확장 0.276.0. [IntelliJ IDEA 2026.3 GitHub 설정](https://www.jetbrains.com/help/idea/settings-version-control-github.html)의 **Clone git repositories using ssh**를 Version Control > GitHub에 추가했다. 계정 저장소 목록은 기존 토큰으로 읽되, SSH를 고른 저장소 복제는 Git SSH 자격 증명으로 보낸다. 서버와 일치하지 않는 SSH 주소는 거절한다. 직접 URL, Git 실행 파일·WSL 선택, Maven importer JDK와 Clone→Trust→Gradle/JDT의 실제 설치본 결과는 별도다. [가져오기 소스 대조](idea-github-ssh-clone-source-125.md)

[DataGrip 2026.3 Data Editor and Viewer](https://www.jetbrains.com/help/datagrip/2026.3/settings-tools-database-data-views.html)의 페이지 탐색 위치 네 선택지를 MySQL/MariaDB 테이블 그리드의 하단 중앙·좌·우 또는 도구막대에 연결했다. 열린 그리드에도 Settings Apply가 전달된다. 질의 결과 그리드와 다른 공급자는 이 설정의 수락 범위에 넣지 않았다. [그리드 범위](datagrip-pagination-position-125.md)

[DataGrip 코드 생성](https://www.jetbrains.com/help/datagrip/2026.3/generating-code.html)의 복수 테이블·뷰 선택을 받아 같은 현재 MySQL/MariaDB 소스에서 최대 32개 Java POJO를 만든다. 파일명 충돌을 먼저 검사하고, 한 번의 폴더 선택·미리보기·확인 뒤 부분 생성은 생성 파일과 실패 이름을 구분한다. Groovy 출력과 설치본 다중 선택의 동일성은 확인하지 않았다. [소스 범위](datagrip-generate-pojos-source-106.md)

Java Ctrl+클릭의 사용자 보고 실패 원인은 정적 자료에서 확정되지 않았다. 기존 설치본 시험의 반복 직접 정의 요청이 클릭 로그로 오인될 수 있어 호버·클릭·직접 요청의 기록을 분리했다. [진단 절차](java-ctrl-click-diagnostic-125.md)에서 등록 0.59.0과 격리 0.125.0을 같은 Java 표본으로 조사한다. [별도 여섯 화면의 42개 관문](datagrip-six-screen-contracts-125.md)은 요구 후보이며 원본·설치본 동일 입력 수락은 0개다.

집중 시험 47/47, 관련 Desktop·Clone 시험 366/366과 329/329, 전체 오프라인 **3,999건 중 3,677건 통과·322건 조건부 건너뜀·실패 0건**이다. 216행 기능 분류는 구현 182·부분 16·미구현 6·호스트 제공 12로 유지한다. Data Editor 설정 34행 소스 판정은 제한된 설정·런타임 연결 5·관련 동작 5·검토 경로 대응 미발견 24다. 원본·설치본 동일 입력 수락은 P0 화면 **0/322**, 공급자 연결 **0/357**, 선정 키맵 **0/400**, 별도 팝업 **0/14**, Data Editor 후보 **0/238**이다. 수치 중 소스 분류는 제품 동등성 점수가 아니다.

[VSIX와 Windows 격리 설치 후보](desktop-01250-package-candidate-20261206.md)의 파일·해시를 확인했다. 화면 버튼·키·포인터 입력은 Windows 잠금 해제 완료 통지 후 [0.125 동일 입력 계획](ui-paired-next-input-plan-125.md)의 Craft Anything CLI 절차로 비교한다. 공개 Release 업로드는 하지 않았다.
