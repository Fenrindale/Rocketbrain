# IntelliJ JAR 아티팩트: 0.138 소스 범위

공식 참고: [Create JAR from Modules](https://www.jetbrains.com/help/idea/2026.3/create-jar-from-modules-dialog.html). 원본 IntelliJ 설치본의 동일 화면을 이번 회차에 조작하지 않았으므로 위치·상태 전환·결과의 동등성은 미판정이다.

Project Structure > Artifacts의 `+ → JAR → From modules with dependencies…`에서 모듈, 이름, 메인 클래스, 라이브러리 처리 방식, 매니페스트 디렉터리, 테스트 포함 여부를 선택한다. Cancel은 저장하지 않고 Apply/OK는 프로젝트 안의 `.rocketbrain/artifacts.json`에 정의를 저장한다. Build > Build Artifacts…에서 저장된 항목을 선택하면 현재 관찰된 main 컴파일 출력과 라이브러리 JAR을 JDK `jar` 도구로 묶는다. 복사형 라이브러리의 `Class-Path`와 `Main-Class`를 생성한다.

범위는 **부분 구현**이다. Extract to target JAR와 Include tests 선택은 저장할 수 있지만 빌드 버튼을 비활성화한다. 지정한 manifest 디렉터리는 정의에 기록하지만 빌드 시 그 디렉터리에 파일을 만들지 않는다. Build Artifacts는 원본의 계단식 메뉴 대신 두 단계 선택 창이다. 기본 Rocketbrain Project 트리에서는 내부 `.rocketbrain` 폴더를 숨기지만 일반 Code OSS 파일 탐색기에는 보일 수 있다. 산출물은 모듈 안의 별도 경로로 제한하며 다른 소유의 파일이나 변경된 기존 산출물이 있으면 덮어쓰지 않는다.

실제 Temurin JDK 25에서 공개 소형 Java 클래스를 컴파일해 생성 JAR의 클래스, `Main-Class`, 복사한 라이브러리와 `Class-Path`를 확인했다. 취소 무변경, 실패 시 기존 JAR 보존, 사용자가 추가·수정한 출력 보존, 경로 junction을 통한 외부 쓰기 차단을 소스 시험으로 확인했다. 원본 IntelliJ와 Rocketbrain 설치본의 버튼·팝업 동일 입력 검증은 **0건**이다.
