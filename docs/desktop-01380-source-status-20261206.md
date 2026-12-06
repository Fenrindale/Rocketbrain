# Desktop 0.138.0 소스 상태

2026-12-06. 내장 확장 0.289.0. [0.137.0](desktop-01370-source-status-20261206.md) 이후 IntelliJ 아티팩트 생성·빌드, DataGrip JDBC 진단 설정 복원, 가져오기 세부 계약 24건, Java Ctrl+클릭 등록본과 후보본의 차이 조사를 더했다. Workbench의 Settings 코드를 별도 모듈로 분리해 단일 파일 크기를 줄였다.

## 구현과 조사

- [JAR 아티팩트](idea-jar-artifact-source-138.md): Project Structure 마법사, 정의 Apply/Cancel, Build 메뉴, 실제 JDK `jar` 산출물. 추출형 라이브러리·테스트 포함·매니페스트 지정 경로·Build 메뉴 배치는 부분 상태다.
- [JDBC Log Settings](datagrip-jdbc-log-settings-source-138.md): 지원 드라이버의 Enabled·Level·연결 요약 선택을 작업공간에 제한적으로 저장하고 재시작 후 복원한다. 임의 로그 경로·사용자 JUL 구성은 적용하지 않는다.
- [가져오기 계약](idea-import-granular-acceptance-138.md): 기존 26개 분기의 하위에 제어·상태 전환 24건을 추가했다. 정식 분모 증가는 0, 동일 입력 수락은 0/24다.
- [Java Ctrl+클릭 읽기 전용 조사](java-ctrl-click-01380-readonly-profile-check.md): 등록 0.59.0과 격리 0.137.0의 Windows 제스처 분기 차이를 확인했다. 전면 실패의 실제 원인은 아직 확정되지 않았다.

## 검증 상태

[VSIX·Windows 격리 설치 후보](desktop-01380-package-candidate-20261206.md)의 파일 내용·해시와 격리 설치본 버전을 확인했다.

통합 JAR·Project·JDBC 시험 **21/21**(실제 JDK 시험 포함), Workbench **356/356**, 확장 빌드가 통과했다. 이 수치는 소스 검증이며 설치본 동등성 증거가 아니다. Windows 잠금 해제 **완료 통지 전**이라 Craft Anything CLI로 원본·설치본 화면에 입력하지 않았다. 동일 입력 수락은 P0 화면 **0/322**, 공급자 연결 **0/357**, 선정 키맵 **0/400**, 별도 팝업 **0/14**다. 기존 216행 분류 **구현 182·부분 16·미구현 6·호스트 제공 12**는 제품 동등성 수치가 아니다.

다음 설치본 관찰은 공개 Java fixture의 Ctrl 호버·Ctrl+클릭, Project Structure 아티팩트 마법사와 Build 결과, DataGrip Diagnostics > Show JDBC Log Settings의 취소·저장·재연결·재시작을 원본과 같은 상태에서 비교한다. [Craft Anything CLI 동일 입력 절차](clean-room-cli-paired-observation.md)를 따른다. 기업 프로젝트 화면과 자격 증명은 캡처하지 않는다.
