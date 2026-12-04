# Desktop 0.77.0 소스 상태

2026-12-04. 내장 확장 버전은 **0.228.0**이다. 이 문서는 0.77 소스의 범위를 기록한다. 0.77 격리 설치 후보의 내용 해시는 [패키지 기록](desktop-0770-package-candidate-20261204.md)에서 확인했다. 원본·설치본의 같은 입력 결과는 아직 확인하지 않았다.

## 연결한 경로

- IntelliJ Settings의 `Version Control → GitHub` 페이지에 Add의 브라우저·토큰·Enterprise 세 경로, 계정 목록, 프로젝트 기본 계정과 제거를 연결했다. 같은 Enterprise 서버의 여러 계정을 별도 ID와 비밀 저장 항목으로 관리하며, 기존 단일 계정 저장소를 계속 읽는다. CLI 임시 계정도 목록에 표시한다. Clone 창에서 같은 서버의 계정을 ID로 선택하면 저장소 목록·검색·추가 페이지·복제에 그 ID를 전달한다. 공식 절차와 현재 소스의 차이는 [계정 설정 기록](idea-github-account-settings-gap-077.md)에 적었다.
- DataGrip `Data Sources and Drivers`의 `Save as Template`에서 로컬 이름 창, 템플릿 목록과 새 데이터 소스 생성을 연결했다. User·Password를 복사하지 않는다. JetBrains Account 동기화와 원본 창의 실제 클릭 결과는 [템플릿 범위](datagrip-data-source-templates-077-source.md)대로 남아 있다.
- MySQL·MariaDB 결과 그리드에 셀 SQL 표현식 메뉴, Value Editor 모드, 같은 타입 셀 다중 선택, 검토·제출을 연결했다. 서버가 값을 평가한 제한된 시험과 남은 SQL 표현식 범위는 [그리드 기록](datagrip-grid-sql-expression-077-source.md)에 구분했다.
- Java 정의 공급자가 요청을 거절하는 준비 조건을 출력하도록 했다. 격리 설치 도구가 기존 시작 메뉴와 제거 등록을 바꾸지 않는지도 이전 0.76 설치 파일로 검사했다. [Ctrl+클릭 조사](java-ctrl-click-qa-isolation-077.md)

## 확인한 범위

| 경로 | 소스·서버 시험 | 원본·설치본 같은 입력 |
| --- | --- | --- |
| GitHub 계정 백엔드 | 53/53 | 미확인 |
| GitHub Settings·Clone 화면 | Workbench 222/222, 계정 설정과 동일 서버 복수 계정 시험 포함 | 미확인 |
| 데이터 소스 템플릿 | 세션·템플릿 32/32 | 미확인 |
| SQL 표현식 셀 | 단위·UI 14/14, 소유 MySQL·MariaDB 서버 각각 1/1 | 미확인 |
| Java 시작·정의 진단 | 23/23 | 미확인 |

원본 관찰과 설치본 수락 원장의 숫자는 화면 **0/322**, 공급자 연결 **0/357** 그대로다. 특히 사용자가 보고한 모든 Java 파일의 `Ctrl+클릭` 실패 원인은 아직 확정되지 않았다. 등록된 Windows 시작 메뉴는 과거 **0.59.0**을 가리키며, 최신 **0.77.0**은 별도의 격리 설치 경로에 있다. 격리 설치의 해시가 일치해도 사용자 설치본 문제의 해결을 뜻하지 않는다.

## 다음 검증

Windows 잠금 해제 알림 뒤 Craft Anything CLI로 원본의 GitHub 계정 추가, DataGrip 템플릿과 그리드 셀 메뉴를 실제 입력해 창 위치·초점·취소·저장 결과를 기록한다. 같은 조건을 0.77 격리 설치본에서 재현하고, 대형 Enterprise 프로젝트의 실제 Clone·Java 정의 이동도 확인한다. 실패한 관문은 화면 및 공급자 원장에서 별도로 추적한다.
