# 기존 Java 소스에서 프로젝트 생성: 045 작업 소스 범위

2026-12-03. [IntelliJ IDEA 공식 가져오기 설명](https://www.jetbrains.com/help/idea/import-project-or-module-wizard.html)의 일반 소스 분기 순서에 따라 이름·위치·형식 → 소스 루트 → 라이브러리 → 모듈 → SDK → 프레임워크 → Create 화면을 연결했다. 화면의 세부 배치와 입력 반응은 원본 IntelliJ 설치본에서 직접 비교하지 않았다. 이 기록은 소스 구현 및 격리 Java 엔진 검증 결과이며 제품 간 동등성 판정이 아니다.

## 구현한 범위

- 외부 빌드 모델이 없는 물리적 Java 폴더에서 검토한 소스 루트와 `lib/`, `libs/`의 로컬 JAR을 선택한다. 한 Java 모듈의 이름과 설정된 JDK를 선택한다. 프레임워크 목록은 비어 있다.
- Create 전에 소스 검토 ID, 선택한 JAR의 SHA-256, JDK 버전, 기존 메타데이터 충돌을 다시 확인한다. Cancel·Back에서 파일을 쓰지 않는다. 생성 실패 시 같은 파일의 하드 링크만 제거하고 원래 소스 파일은 건드리지 않는다.
- 생성 결과는 `.project`, `.classpath` 및 `.rocketbrain/project.json`(directory 형식) 또는 `<name>.rbproject`(file 형식)이다. JDT가 읽는 `.project`/`.classpath`에 소스 루트, 로컬 JAR, JavaSE SDK 컨테이너를 기록한다. 생성 후 기존 Eclipse 모델 가져오기 경로에 넘긴다.
- 다른 출력 위치, 이미 Maven/Gradle/Eclipse 모델이 있는 폴더, 여러 모듈 병합·분할, 라이브러리 병합·분할, 추가 JAR 위치, 새 JDK 추가 및 프레임워크 자동 설정은 이 Create 경로에 포함되지 않는다. 해당 선택을 완료로 표시하지 않는다.

## 검증

- 코어·컨트롤러·데스크톱 화면 단위 테스트에서 단계별 Back, 선택 보존, Create 인계, Cancel과 충돌 시 파일 보존을 확인했다.
- 별도로 생성한 임시 Java 프로젝트와 JAR을 관리된 Eclipse JDT LS 1.63에 열었다. `java.project.getAll`에 프로젝트가 나오고, `java.project.getSettings`에 선택한 소스 루트와 Java nature가 나오며, `java.project.getClasspaths`에 선택한 JAR이 나오는 것을 확인했다. 이 검사는 GUI가 아니라 LSP의 응답이다.

## 남은 수락 조건

원본 IntelliJ와 설치된 Rocketbrain에서 같은 합성 폴더로 마법사의 화면 배치·Back/Cancel·SDK 추가·복수 모듈·프레임워크·충돌 처리·재열기를 비교해야 한다. 현재 Windows 잠금 상태에서는 원본이나 Rocketbrain 설치본에 입력을 보내지 않았다. `IDEA-WF-SOURCE-IMPORT-001`과 `P0-SCREEN-026`의 설치본 검증은 여전히 미완료다.
