# Desktop 0.109.0 소스 상태

2026-12-05. 내장 확장 0.260.0. 이 기록은 공식 문서, 소스, 합성 UI, 패키지 및 제한된 백엔드 검사를 구분한다. IntelliJ IDEA·DataGrip 원본과 Rocketbrain 설치본의 같은 입력 수락 기록은 아직 없다.

| 대상 | 이번에 연결한 범위 | 남은 확인 |
| --- | --- | --- |
| Clone 후 프로젝트 열기 | IntelliJ·DataGrip의 `Open project in` Ask/New/Current 설정을 Clone 후 열기에 적용했다. DataGrip Ask 화면의 `Attach`는 검증된 복제 폴더를 현재 Files에 붙인다. 폴더가 0개인 DataGrip 기본 프로젝트도 별도 종류 조회 후 Attach를 제안한다. [세부 범위](enterprise-clone-placement-source-109.md) | 원본·설치본의 Clone·신뢰·창 선택·Attach 입력, 사용자가 겪은 Enterprise 인증/가져오기 실패 단계. |
| SQL Server Instance | 중앙 데이터 소스 창의 선택적 이름을 Test→Apply→재열기로 전달한다. 이름이 있으면 기본 Port 1433을 JDBC 주소에서 생략하며, 다른 Port와 이름의 동시 입력을 거부한다. [공급자 감사](datagrip-provider-implementation-audit-109.md) | 원본의 Instance **선택 목록** 대신 현재는 텍스트 입력이다. 실제 SQL Server·원본/설치본 화면, 인증·URL only 등 다른 분기는 확인하지 않았다. |

현재 공급자 카탈로그 51개 중 소스에서 확인한 경로는 중앙 연결 11개, 별도 MongoDB 1개, 전용 연결 경로 미발견 39개다. 범용 JDBC 선택지를 공급자별 구현으로 세지 않았다. 공급자 동일 입력 관문은 **0/357**이다. IntelliJ 공식 고유 본문 **1,275/1,275개**와 DataGrip에서 직접 연결이 빠졌던 주제 **474/474개**를 분류했다. 후자 중 466개는 요구사항·후보 연결 제안, 8개는 적용 불가다. 공식 문서 분류는 설치본 기능 동등성의 증거가 아니다.

Clone·DataGrip 프로젝트·SQL Server·데스크톱 통합 집중 시험 **380/380**, 전체 오프라인 시험 **3,868건 중 3,550 통과·318 조건부 건너뜀·실패 0건**, 확장 빌드가 통과했다. 실서버·JDT 등 조건이 없는 시험은 건너뜀으로 유지했다. [VSIX·Windows 설치 파일·격리 설치본](desktop-01090-package-candidate-20261205.md)의 해시도 일치했다. 등록 설치본 0.59.0은 변경하지 않았다.

Craft Anything CLI의 clean-room 세션은 대상·증거 0건이다. Windows 잠금 해제 완료 통보 전 원본·Rocketbrain 설치본에 입력하지 않았다. 원본과 동일 조건의 수락 수는 P0 화면 **0/322**, 공급자 연결 **0/357**, 선택 키맵 **0/400**이다. 216행 기능표의 기존 집계 **구현 182·부분 16·미구현 6·호스트 제공 12**는 완성률이 아니다. 다음 우선순위는 공개 Java 표본의 Ctrl+호버·클릭, Clone→Trust→Import, DataGrip 데이터 소스/결과 화면의 같은 입력 관찰이다.
