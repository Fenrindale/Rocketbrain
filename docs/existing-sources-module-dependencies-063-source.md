# 기존 소스 가져오기: 모듈 참조 소스 검증 (0.63 후보)

IntelliJ IDEA의 [기존 소스 프로젝트 가져오기](https://www.jetbrains.com/help/idea/import-project-or-module-wizard.html)는 소스 루트·라이브러리·모듈 구조·SDK를 검토한다. [모듈 의존성](https://www.jetbrains.com/help/idea/working-with-module-dependencies.html)은 다른 모듈을 컴파일 및 실행 클래스패스에 넣는다. Rocketbrain의 Java 엔진인 JDT LS에는 [Eclipse 프로젝트 빌드 경로](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.user/reference/ref-properties-build-path.htm)의 프로젝트 참조가 필요하다.

이번 소스 변경은 기존 소스 마법사의 모듈 단계에서 각 물리 모듈이 참조할 다른 모듈을 명시적으로 선택하게 한다. 기본 선택은 없다. 선택한 참조만 `.classpath`와 `.project`, Rocketbrain 프로젝트 메타데이터에 기록한다. 모듈 이름과 위치, 중복·자기 참조·순환 참조를 생성 전에 검증하며, 선택 변경은 검토 ID를 바꾼다. Cancel·Back은 메타데이터를 만들지 않는다. 기존 JAR 해시·소스 루트 소유권·메타데이터 충돌 검사는 유지한다.

소스 시험 7건과 마법사 DOM 입력 시험 4건을 통과했다. 관리 중인 JDK 25·JDT LS 1.63으로 두 모듈을 실제 생성한 뒤 `worker`의 `Api.answer()` 호출에서 `api`의 `Api.java` 선언으로 정의 이동 1건이 통과했다. 이 결과는 해당 구성의 Java 엔진 동작만 증명한다. 원본 IntelliJ 화면과 Rocketbrain 설치본에서 같은 마법사·Ctrl+클릭 입력을 대조하는 검증은 Windows 잠금 해제 알림 전이라 진행하지 않았다.

모듈 자동 추론, 빌드 모델의 동적 의존성, 임의 Merge/Split, 테스트 전용 의존 범위, 기존 프로젝트의 의존성 편집은 남아 있다. P0-SCREEN-026의 소스 판정은 부분이며 설치본 화면 수락 수치는 늘리지 않는다.
