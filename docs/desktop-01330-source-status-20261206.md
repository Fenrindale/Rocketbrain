# Desktop 0.133.0 소스 상태

2026-12-06. 내장 확장 0.284.0. [0.132.2](desktop-01322-source-status-20261206.md)의 DataGrip Copy 경로 수정 위에 Project 파일 중첩과 Java Javadoc 진입점을 추가했다. 원본 IntelliJ IDEA/DataGrip과 Rocketbrain 설치본의 같은 입력 비교는 아직 없다.

- [IntelliJ Project File Nesting](idea-file-nesting-source-133.md)은 Project 헤더 Options > Appearance > File Nesting 대화상자의 규칙 추가·제거·OK·Cancel과 Project·Packages·Project Files·사용자 스코프의 한 수준 묶음을 연결한다. 파일 URI와 실제 위치는 유지한다. 원본 기본 규칙과 팝업 배치, 설치본 결과는 미검증이다.
- [Java Add Javadoc](idea-javadoc-source-133.md)은 로컬 Java 선언 이름에서 `Alt+Enter` Code Action을 제공한다. 메서드의 파라미터·반환·예외 태그를 만들고 기존 주석과 호출 위치는 건드리지 않는다. `/**`/`///` Enter 완성, Tools > Generate Javadoc 대화상자, 편집기 렌더링·Fix Doc Comment는 아직 별도 흐름이다.
- [DataGrip Copy 디렉터리 열기](datagrip-copy-directory-open-contract-133.json)는 체크·해제, 프로젝트·첨부·외부 대상별 추가 7관문을 `T1R3`에 연결했다. 공식 문서만으로 디렉터리 편집기 형태를 확정할 수 없어 현재 Files 선택을 원본 동등성으로 승인하지 않았다. 원본·설치본 수락은 0/7이다.
- [IntelliJ 추가 후보 원장](idea-p1-traceability-gaps-131.json)의 103개 중 제한된 소스 경로 9개, 전용 표식 미발견 12개, 소스 경로 미판정 82개다. 설정 컨트롤 226행 중 25행은 개별 수락 계약이 있다. [DataGrip 미연결 원장](datagrip-orphan-control-ledger-131.json)의 593행 중 5행에 제한된 소스 경로와 계약이 있고, 디렉터리 Copy 시나리오 계약 1개가 추가됐다.

병합 관련 소스 시험 **60건 통과·1건 Windows 링크 권한으로 건너뜀**, Workbench **346/346**, 확장 빌드와 VSIX 41개 파일 내용·CRC가 통과했다. [격리 설치본 기록](desktop-01330-package-candidate-20261206.md)은 별도다. 기존 216행 상태 **구현 182·부분 16·미구현 6·호스트 제공 12**는 변경하지 않았고 제품 동등성 수치가 아니다. 원본·설치본 같은 입력 수락은 P0 화면 **0/322**, 공급자 **0/357**, 선정 키맵 **0/400**, 별도 팝업 **0/14**다.

후속 Windows CI는 Javadoc 액션 등록 시 Java 활성화가 끊기는 회귀 2건과 복사 대상 경로 별칭을 원시 문자열로 비교한 시험 1건 때문에 실패했다. 두 원인은 다음 0.134 후보에서 수정했다.
