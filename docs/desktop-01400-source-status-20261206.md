# Desktop 0.140.0 소스 상태

2026-12-06. 내장 확장 0.290.0. [0.139 요구사항 조사](census-01390-status-20261206.md)의 가져오기 세부 계약 중 네 경로를 구현·실측했고, Eclipse 메타데이터 위치의 엔진 장애를 분리했다.

- [기존 소스의 `.idea`·루트 `.iml` 충돌](idea-import-granular-acceptance-138.json): 마법사에서 Yes/No/Cancel을 선택한다. Yes는 원본 바이트를 프로젝트의 복구 폴더로 옮기고 새 활성 `.idea`·`.iml`·JDT 메타데이터를 만든다. 실패 시 원본을 복원한다. No는 기존 파일을 유지한 채 첫 페이지로 돌아간다. 중첩 모듈 `.iml`과 파일 기반 형식의 충돌 교체는 범위 밖이다.
- [Maven Importing의 JDK·VM 옵션](idea-maven-importer-jdk-architecture-129.md): 설정 Apply 전 검사하고 실제 JDT/m2e 프로세스의 JDK·인자에 전달한다. 공개 5모듈 Maven 표본에서 JDT 가져오기와 정의 이동을 확인했다. m2e가 언어 서버 JVM에 들어 있으므로 별도 importer 전용 프로세스는 없다. 이 항목은 부분 상태다.
- [Gradle Link Project](gradle-link-140.md): 도구창 버튼에서 물리 빌드 파일, 현재 설정, 신뢰된 모델을 검토한다. 별도 루트는 작업공간 폴더로 추가하고 JDT가 Gradle 프로젝트를 보고한 뒤에만 연결 성공을 표시한다. 프로젝트별 설정·Unlink/Relink와 설치본 재시작은 남았다.
- [Gradle 소스셋·언어 수준·의존성](gradle-source-set-140.md): 실제 Gradle 9.7.1/JDT LS 1.63.0/Temurin 25의 독립 2모듈 표본에서 main/test 4루트, Java 21/17, app→core 선언 이동과 재동기화·재시작 뒤 모델 유지를 확인했다. 기존 Spring Gradle 표본은 오프라인에 Spring Boot 플러그인이 없어 이 검사에서 모델 판정을 못 했다.
- [Eclipse 메타데이터 위치](eclipse-import-metadata-isolation-140.md): 기존 Eclipse `.project`가 JDT 초기 자동 탐색에서 가져오기 명령 전에 바뀌었다. 탐색 제외는 원본을 보존하지만 모델을 만들지 않는다. 별도 위치에 실제 Java 모델을 만들고 원본을 보존하는 경로는 미구현이다.

통합 소스 회귀 **391/391**, 실제 Gradle 모델 시험 **1/1**, 실제 Maven importer JDT 시험 **1/1**, 확장 빌드, VSIX 41파일 내용·ZIP CRC, [격리 설치 후보](desktop-01400-package-candidate-20261206.md)의 버전·해시 검사가 통과했다. 기존 216행의 **구현 182·부분 16·미구현 6·호스트 제공 12** 분류는 이번에 바꾸지 않았다. 이 분류는 제품 동등성 수치가 아니다.

Windows 잠금 해제 완료 통지 전이라 Craft Anything CLI로 원본 IntelliJ·DataGrip과 Rocketbrain 설치본의 같은 입력을 관찰하지 않았다. P0 화면 **0/322**, 공급자 연결 **0/357**, 선정 키맵 **0/400**, 별도 팝업 **0/14**다. 다음은 공개 Java 표본의 Ctrl 호버·Ctrl+클릭, 가져오기 네 경로의 버튼·설정·취소·재열기, DataGrip 연결 화면의 위치·결과를 원본과 같은 조건에서 대조하는 것이다.
