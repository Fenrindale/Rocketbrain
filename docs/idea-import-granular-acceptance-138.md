# IntelliJ 프로젝트 가져오기 세부 수락 계약 24건

2026-12-06. [기계 판독 원장](idea-import-granular-acceptance-138.json)은 기존 [26개 가져오기 분기](idea-import-flow-census-092.json)의 하위 제어·상태 전환을 24건으로 나눈다. 정식 분기 수와 P0 화면 분모는 늘리지 않았다. 근거는 IntelliJ IDEA 2026.3 공식 설명과 Rocketbrain `67acb52a` 소스다. 이번에 IntelliJ 또는 Rocketbrain 설치본에 입력한 횟수는 **0**이며 원본·설치본 동일 입력 수락도 **0/24**다.

| 범위 | 세부 계약 | 소스 대조에서 드러난 차이 |
| --- | ---: | --- |
| 기존 소스 마법사 | 6 | 기존 `.idea`·`.iml` 교체 선택, 라이브러리 Merge/Split, 선택 모듈 Merge/Split, Spring 외 프레임워크 |
| Eclipse 가져오기 | 6 | 모듈 메타데이터 위치, Eclipse 파일 링크, 테스트 경로 패턴, 코드 스타일, 사용자 라이브러리, 현재 프로젝트에 모듈 추가 |
| Maven 가져오기 | 3 | 생성 소스 범위, 의존성 타입, 가져오기 전용 JDK·VM 옵션 |
| Gradle 가져오기·설정 | 6 | 다중 프로젝트 링크·재링크, 프로젝트별 설정, 실행기 선택, wrapper task, 새 빌드 파일 알림 |
| 신규 프로젝트·신뢰·모델 결과 | 3 | 마법사 안의 JDK 다운로드, Trusted Locations, Gradle source set·언어 수준·의존성 결과 |

소스 판정은 **제한된 기존 경로 16건, 조사 범위에서 전용 제어를 찾지 못한 경로 7건, 이미 알려진 Maven importer JDK 공백 1건**이다. 이는 기능 완료율이 아니다. 개별 항목의 진입 위치·표본·행동·취소/오류·성공·재열기와 소스 경로는 JSON에 있다. 현재 소스가 호스트 기능을 통해 같은 결과를 내는지는 별도 설치본 검사가 필요하다.

## 공식 근거와 기존 원장의 차이

- [기존 소스 가져오기](https://www.jetbrains.com/help/idea/2026.3/import-project-or-module-wizard.html)는 기존 프로젝트 파일 교체 확인, 라이브러리와 모듈 각각의 Merge/Split, SDK 추가, 프레임워크 선택을 별도 단계로 설명한다. [기존 공식 본문 검토](idea-import-official-body-review-104.json)는 이를 질문으로만 묶었고 [기존 소스 구현](../desktop/workbench/rocketbrainTitlebar.ts)은 JAR 체크박스와 전체 병합/폴더별 분리만 제공한다. 이번 원장은 각 선택의 취소·결과까지 별도 수락 대상으로 만든다.
- [Eclipse 가져오기](https://www.jetbrains.com/help/idea/2026.3/import-project-from-eclipse-page-1.html)는 프로젝트 가져오기와 **열린 프로젝트에 모듈 추가**를 구분하고, 메타데이터 위치·원본 Eclipse 파일 연결·테스트 경로·코드 스타일·조건부 사용자 라이브러리를 보여 준다. Rocketbrain의 [Eclipse 소스 검토](eclipse-workspace-import-070.md)는 여러 프로젝트 선택과 `.classpath` 분석을 지원하지만 이 화면 선택의 다수는 부분 상태다.
- [Maven Importing](https://www.jetbrains.com/help/idea/2026.3/maven-importing.html)은 generated-sources, dependency types, importer JVM/VM options를 별도 설정으로 제시한다. [기존 Maven 설정 정정](idea-maven-import-contract-120.md)은 Runner와 importer JDK를 구분했지만 각 설정 변경이 프로젝트 모델에 미치는 결과는 아직 수락 계약이 없었다.
- [Gradle 프로젝트](https://www.jetbrains.com/help/idea/2026.3/gradle.html)와 [Gradle 설정](https://www.jetbrains.com/help/idea/2026.3/gradle-settings.html)은 여러 linked root, 빌드 파일에서 재링크, 프로젝트별 JVM·배포판, 빌드/테스트 실행기, wrapper task를 구분한다. Rocketbrain의 [도구창 소스 기록](idea-maven-gradle-tool-windows-source-2026-12-03.md)은 Reload/작업 실행의 범위와 Link/Unlink 공백을 이미 언급했으나 입력·취소·재시작 계약은 없었다.
- [신규 프로젝트](https://www.jetbrains.com/help/idea/2026.3/new-project-wizard.html), [프로젝트 신뢰](https://www.jetbrains.com/help/idea/2026.3/project-security.html), [빌드 도구 가져오기 과정](https://www.jetbrains.com/help/idea/2026.3/importing-process.html)은 JDK 다운로드, Trusted Locations의 후속 동작, Gradle source set 모듈·언어 수준·의존성 결과를 명시한다. 현재 JDT 구성 요소와 소스 루트 수는 관찰하지만 이 결과 전체를 원본과 동일하게 확인한 것은 아니다.

## 적용 순서

먼저 P0의 메타데이터 교체 확인, Eclipse 메타데이터 위치, Maven importer JDK, Gradle Link, Gradle source-set 결과를 공개 소형 표본에서 원본과 대조한다. 이어 P1을 같은 시작 상태·화면 크기·키/포인터 입력으로 기록한다. 잠금 해제 **완료 통지 후** [Craft Anything CLI 동일 입력 절차](clean-room-cli-paired-observation.md)를 사용하고, 각 항목은 원본 결과와 Rocketbrain 격리 설치본 결과를 사람이 확인한 뒤에만 수락한다. 비공개 Enterprise 저장소·자격 증명·원시 화면은 이 원장에 넣지 않는다.
