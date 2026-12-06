# Desktop 0.134.0 소스 상태

2026-12-06. 내장 확장 0.285.0. [0.133.0](desktop-01330-source-status-20261206.md)의 Windows CI에서 실패한 Java Javadoc 활성화 회귀 2건과 Windows 경로 별칭 시험 1건을 수정했다. 앞선 CI는 총 4,065건 중 3,705건 통과·3건 실패·357건 건너뜀으로 종료됐다. 이번 후보는 전체 오프라인 시험과 Windows CI **10/10**을 통과했다.

- [Java 정의 탐색](java-navigation-stale-source-index-134.md)은 복원할 수 없는 저장 소스 인덱스 때문에 주 JDT의 Maven·Gradle 가져오기가 모두 꺼지는 소스 결함을 고쳤다. 복원 실패 시 일반 가져오기를 다시 켠다. 사용자가 겪은 Ctrl+클릭 전면 실패의 실제 원인은 설치본 입력 전까지 확정하지 않는다.
- [Enterprise Clone→Java](enterprise-clone-source-recognition-audit-134.md)는 Java 가져오기에서 소스를 인식한 두 반환 상태를 Clone 화면의 성공 경로에 연결했다. [실제 Enterprise 헤드리스 시험](enterprise-live-clone-import-headless-134.md)에서 얕은 Clone과 원격 HEAD 일치, Java 파일 5,015개, 실제 JDT Gradle 프로젝트 15개·소스 루트 44개·메서드 선언 응답 1개를 확인했다. 설치본 화면 결과는 별도 판정한다.
- [DataGrip 결과 SQL](datagrip-result-sql-popup-source-134.md)은 쿼리 결과 그리드의 SQL 버튼·팝업에 재실행·복사·소스 위치 이동을 연결했다. 4,000자를 넘는 캡처는 단축 표시하고 복사·재실행을 막는다. [일곱 관문](datagrip-result-sql-popup-contract-134.json)의 원본·설치본 쌍 수락은 0/7이다.
- Java가 활성화된 뒤 Javadoc 액션의 등록이 실패해도 Java 탐색과 DB 초기화가 계속되도록 시작 경로를 분리했다.

병합 집중 시험 **412/412**, 결과 그리드 시험 **51/51**, 확장 빌드는 통과했다. 전체 오프라인 시험은 **4,103건 중 3,780건 통과·0건 실패·323건 건너뜀**으로 끝났다. VSIX 41개 파일의 내용·CRC와 [격리 설치 패키지](desktop-01340-package-candidate-20261206.md) 해시도 확인했다. 기존 216행 기능 분류 **구현 182·부분 16·미구현 6·호스트 제공 12**는 제품 동등성 수치가 아니다. 원본·설치본 같은 입력 수락은 P0 화면 **0/322**, 공급자 **0/357**, 선정 키맵 **0/400**, 별도 팝업 **0/14**다. Windows 잠금 해제 완료 통지 전에는 제품에 입력하지 않았다.
