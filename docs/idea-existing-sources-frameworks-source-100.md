# Existing Sources: Frameworks 소스 구현 범위

2026-12-05. `File > New > Project from Existing Sources`의 일반 Java 소스 분기에서 Frameworks 페이지는 이전까지 선택 항목이 없고 항상 빈 배열을 제출했다. 이번 변경은 검출 가능한 Spring 구성에 한정해 선택, 생성, 재열기 모델을 연결한다.

## 근거와 구현

- [IntelliJ 공식 가져오기 안내](https://www.jetbrains.com/help/idea/import-project-or-module-wizard.html)는 소스 루트, 라이브러리, 모듈, SDK 다음에 검출된 프레임워크 지원을 선택하고, 구성 파일을 유형 또는 디렉터리로 묶어 볼 수 있다고 설명한다.
- [IntelliJ 공식 Spring 안내](https://www.jetbrains.com/help/idea/spring-projects.html)는 XML 또는 `@Configuration`을 통한 Spring 자동 감지와, 여러 애플리케이션 컨텍스트 매핑에서 Spring facet의 역할을 설명한다.
- Rocketbrain은 선택한 Java 소스 루트의 `@Configuration`/`@SpringBootApplication`과 물리 프로젝트 안의 Spring beans XML을 제한된 범위로 읽는다. 이 신호가 있을 때만 Spring 후보를 표시한다. 후보는 기본적으로 선택하지 않는다. 사용자는 파일 목록을 유형/디렉터리로 묶어 보고, Back 후 선택을 유지하거나 Cancel로 버릴 수 있다.
- Create는 후보를 다시 검증하고, 선택한 경우 `.rocketbrain/project.json` 또는 파일 기반 프로젝트 메타데이터에 `frameworks: ["spring"]` 및 감지한 구성 파일을 기록한다. 검토 후 구성 파일이 바뀌면 생성 검토를 무효화한다. Project Structure > Facets는 이렇게 생성된 일반 Java 프로젝트의 Spring 선택과 가져오기 시점 구성 파일을 읽기 전용으로 보여 준다. 프로젝트 열기 이후 Spring 분석은 기존 자동 감지 경로를 사용한다.
- NetBeans Ant 프로젝트는 검토에서 확인한 `build.xml`과 `.nbproject`를 보존한 채 이 소스 생성 경로를 사용할 수 있다. 다른 Ant 빌드 파일은 그대로 차단한다.
- 스캔 한도에 도달해 Spring 증거를 찾지 못한 경우에도 Frameworks 화면은 '없음'으로 확정하지 않고 검색이 불완전하다고 알린다.

## 아직 필요한 원본 직접 관찰

원본 IntelliJ 마법사의 Frameworks 페이지를 직접 입력 관찰하지 않았다. 설치본과의 동등성 판정에는 동일한 Java/Spring 표본으로 다음을 확인해야 한다.

1. Spring 후보의 실제 기본 선택, 체크박스 위치, 유형/디렉터리 묶음의 조작과 파일 목록 표현.
2. 소스 루트 선택 변경, 여러 모듈, XML 구성과 Java 구성의 조합에서 후보와 최종 생성 모델.
3. Back, Cancel, Create 이후 원본 Project Structure의 Spring facet/컨텍스트 표시와 재열기 결과.
4. 같은 입력을 Rocketbrain 설치본에서 눌러 확인한 결과.

현재 소스 구현은 Spring의 단일 일반 Java 모듈만 허용한다. 구성 클래스나 XML의 다중 애플리케이션 컨텍스트 연결, 임의 프레임워크 목록, 빌드 모델 기반 프로젝트에 대한 facet 수정은 이 변경의 범위에 없다. 이 변경을 원본 UI 또는 설치본 1:1 수락으로 기록하지 않는다.
