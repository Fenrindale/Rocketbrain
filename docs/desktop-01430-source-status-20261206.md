# Desktop 0.143.0 소스 상태

2026-12-06. 내장 확장 0.293.0. 이번 범위는 DataGrip 데이터 소스 복제·클립보드와 단일 Eclipse Java 프로젝트 가져오기다.

- Data Sources and Drivers에서 MySQL·MariaDB 소스를 복제하면 저장된 암호의 유효기간과 범위를 유지한다. 같은 창에서 원본을 편집하고 복제해 적용해도 원본의 변경이 복제의 기준 버전을 먼저 무효화하지 않는다. 전역 소스를 복제하면서 암호를 바꿔도 전역에 저장한다. [복제·클립보드 범위](datagrip-duplicate-and-clipboard-143.md)
- Database Explorer의 Copy Data Source와 Paste Data Source는 기본 TCP MySQL·MariaDB의 비밀번호 없는 단일 XML을 다룬다. 클립보드 가져오기는 새 프로젝트 소스 초안으로 열고 적용 전 취소할 수 있다. 다른 JDBC 클래스, 사용자 스키마 매핑, 작업 폴더, URL 내 자격 정보는 조용히 버리지 않고 거부한다. 원본 DataGrip 2026.3의 XML 전체 형태와 원본 앱의 붙여넣기 결과는 확인하지 않았다.
- 순수한 단일 Eclipse Java 프로젝트의 별도 모델 선택을 Project from Existing Sources, Open Project의 `.project` 파일·폴더, Import Project 명령에 연결했다. JDT는 앱 저장소의 shadow 모델을 쓰고 원본 `.project`·`.classpath`를 보존한다. 다중 루트에 Eclipse 메타데이터가 있으면 자동 Java 가져오기를 보류한다. 원본 위치 선택은 최종 가져오기 검토와 Trust 이후에만 저장하며 취소·Safe Mode는 선택을 남기지 않는다.
- 실제 JDT 통합 시험에서 두 소스 루트·로컬 JAR과 원본 파일로의 정의 이동, 재시작 후 이동, 원본 파일 보존을 확인했다. 이 격리 경로의 Ctrl+클릭은 원본 프로젝트 내부 파일 대상으로 제한된다. JDK `jdt:` URI와 외부 JAR 정의 이동, 다중·혼합 Eclipse 모델, 자동 완성·진단·Java Projects 표시의 설치본 수락은 남아 있다.

집중 소스 시험 **53/53**, Java 가져오기 회귀 **123/123**, 실제 JDT 시험 **1/1**, 확장 빌드와 VSIX 41파일 검사가 통과했다. [소유 임시 DB 시험](../test/connection-copy-live-143.js)은 MySQL **8.4.13**과 MariaDB **11.4.8**에서 복제·클립보드·전역 범위 보존을 각각 통과했고 사용 포트는 종료 후 닫혔다. 전체 오프라인 첫 실행은 **3,892통과·1실패·326건너뜀**이었다. 실패한 Quick Definition 시험의 VM 모형에 새 Eclipse 감지 함수를 주입하지 않았던 테스트 설정을 수정했고 해당 시험 **1/1** 재실행이 통과했다. 최종 소스 전체 검사는 공개 CI 결과를 기다린다. [격리 설치 후보](desktop-01430-package-candidate-20261206.md)의 파일 해시와 설치된 Workbench 내용은 확인했다. 216행 분류는 **구현 181·부분 17·미구현 6·호스트 제공 12**이며 전체 제품 동등성 수치가 아니다.

Windows 잠금 해제 완료 통지를 기다리고 있어 Craft Anything CLI로 원본·설치본에 같은 포인터·키 입력을 보내지 않았다. 쌍 수락은 P0 화면 **0/322**, 공급자 연결 **0/357**, 선정 키맵 **0/400**, 별도 팝업 **0/14**다. 다음 순서는 Java Ctrl+클릭 실패 재현, DataGrip XML Copy/Paste와 데이터 소스 대화상자 같은 입력 대조, Eclipse 일반·격리 모드의 설치본 가져오기다.
