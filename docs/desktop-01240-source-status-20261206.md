# Desktop 0.124.0 소스 상태

2026-12-06. 내장 확장 0.275.0. Enterprise Clone 창에서 토큰이 비어 있을 때 기존 GitHub CLI 로그인으로 연결한다. 실제 Enterprise 세션의 인증·저장소 조회와 비공개 기존 사본의 Clone 후 Java 가져오기 연속성을 헤드리스로 확인했다. [경로와 검증](enterprise-clone-cli-login-124.md)

DataGrip 모드의 SQL `Ctrl+Shift+P`는 제한된 정적 모델에서 열·리터럴·지원 SELECT 함수의 타입을 편집기 위치에 표시한다. 문서·커서·카탈로그 변경 뒤 결과를 버린다. [지원 범위](datagrip-sql-type-info-source-124.md)

Database Explorer `Add → Workspace Data Source`에서 하나의 세션 소스를 만들고 기본 콘솔을 자동으로 연다. 콘솔의 `Ctrl+Enter`는 MySQL/MariaDB 프로필을 읽기 전용으로 조회해 최대 두 소스의 제한된 메모리 JOIN 결과를 Database Output에 표시한다. 소유 MariaDB 11.4.8과 MySQL 8.4.13에서 조회와 원본 행 수 불변을 확인했다. 원본 DuckDB SQL과 다른 메모리 엔진 및 QuickPick 화면은 부분 구현이다. [범위와 실서버 기록](workspace-data-source-124.md)

[선정 Windows 키맵 400행의 0.123.0 설치 파일 정적 감사](keymap-installed-01230-source-audit.md)는 삽입 키맵 326행, 내장 확장 키 4행, 네이티브 명령 차이 4행, 등록 미확정 18행을 구분했다. [Data Editor 설정 34행의 소스 재대조](datagrip-data-editor-viewer-repo-audit-124.md)는 제한된 설정·동작 연결 4행, 관련 동작만 6행, 검토 경로에 대응 미발견 24행을 기록했다. 두 결과 모두 원본과 설치본을 누른 검증이 아니다.

통합 빌드, SQL Type Info 관련 시험 49개, Workspace 관련 시험 58개, Enterprise 화면·백엔드·기존 사본 시험, 요구사항 원장 검사와 공개 파일 검사를 통과했다. 전체 오프라인 시험은 **3,990건 중 3,668건 통과·322건 조건부 건너뜀·실패 0건**이다. VSIX 41개 파일의 내용·CRC, [Windows 격리 설치본](desktop-01240-package-candidate-20261206.md)의 Workbench·확장·결과 UI bundle 해시와 업데이트 메타데이터도 확인했다. 원본 대비 화면 입력 검증은 별도다.

기존 216행 분류는 구현 182·부분 16·미구현 6·호스트 제공 12로 유지한다. 이 분류는 제품 완성률이 아니다. 원본·Rocketbrain 설치본 동일 입력 수락은 P0 화면 **0/322**, 공급자 연결 **0/357**, 선정 키맵 **0/400**, 별도 팝업 **0/14**다. Data Editor 설정 후보 관문 **0/238**은 별도 분모다. Windows 잠금 해제 완료 통보 후 [원본·등록본·격리 후보 입력 계획](ui-paired-next-input-plan-124.md)을 실행한다.
