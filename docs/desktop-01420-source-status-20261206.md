# Desktop 0.142.0 소스 상태

2026-12-06. 내장 확장 0.292.0. [0.141 가져오기·열기 재점검](import-open-lifecycle-audit-141.md)의 DataGrip 전역 설정 ZIP 공백을 제한된 범위에서 연결했다.

- [설정 ZIP 가져오기](datagrip-settings-zip-application-142.md)는 전역 MySQL/MariaDB 데이터 소스와 기본 드라이버 **설명**을 구성요소별로 미리 보고 선택한다. 전역 소스는 다른 프로젝트의 Database Explorer에도 나타나며 저장 후 재시작에 남는다. 비밀번호·토큰·JAR·다른 공급자 설정은 가져오지 않는다. 드라이버 설명은 저장되지만 아직 Data Sources and Drivers의 드라이버 목록·연결 설정에 사용되지 않는다.
- ZIP에 Code Style 오류가 있어도 안전 검사에 통과한 DB 구성요소는 별도로 검토·적용할 수 있다. ZIP 경로·CRC·압축 안전 오류는 전체 입력 거부로 유지한다. Apply 전 충돌·변경·취소를 검토하고, 전역 소스와 설명을 함께 고른 경우 한 번의 저장 호출로 적용한다. 여러 앱 프로세스 간 동시 수정에 대한 원자성은 보장하지 않는다.
- 전역 DB 저장값이 손상되거나 미래 버전이면 해당 전역 소스 경로를 비활성화하고 Startup 출력에 이유를 남긴다. Java와 기존 프로젝트 DB 시작은 이어간다. 손상된 저장값을 자동 덮어쓰지 않는다.
- [Java Ctrl+클릭 정적 조사](java-ctrl-click-01410-static-and-paired-gates.md)는 0.141 격리 설치본에 Windows 제스처 분기와 Java 정의 제공자가 포함됨을 확인했다. 사용자의 모든 클릭 무반응 원인은 현재 창 입력·엔진·언어·포인터 결과를 보지 않아 확정하지 않았다. [Craft CLI 동일 입력 계획](desktop-01410-paired-java-navigation-cli-plan.md)을 준비했다.

통합 집중 소스 시험 **128/128**, 0.142 통합 직후 Workbench 전체 **359/359**, 검토 후 관련 ZIP 화면 시험 **5/5**, 확장 빌드가 통과했다. 0.141 소스 HEAD `35a08661`의 공개 GitHub Actions는 Windows 오프라인 시험을 포함해 모두 통과했다. [0.142 격리 설치 후보](desktop-01420-package-candidate-20261206.md)의 VSIX·설치 파일·설치된 Workbench 내용도 해시로 확인했다. 0.142의 현재 공개 CI 결과는 [PR 검사](https://github.com/Fenrindale/Rocketbrain/pull/53/checks)에서 SHA별로 확인한다. 216행의 **구현 182·부분 16·미구현 6·호스트 제공 12** 분류를 이번에 올리지 않았다. 이 분류는 제품 동등성 점수가 아니다.

Windows 잠금 해제 완료 통지 전이므로 원본 DataGrip 2026.3 ZIP, 원본 IntelliJ·DataGrip과 Rocketbrain 설치본의 같은 입력, 실제 MySQL/MariaDB 연결은 확인하지 않았다. 쌍 수락은 P0 화면 **0/322**, 공급자 연결 **0/357**, 선정 키맵 **0/400**, 별도 팝업 **0/14**다. 다음 우선순위는 같은 공개 Java 표본의 Ctrl 호버·클릭을 원본과 설치본에서 먼저 대조하고, 원본의 비밀 없는 DataGrip ZIP을 생성해 미리보기·선택·취소·재시작·연결 결과를 단계별로 비교하는 것이다.
