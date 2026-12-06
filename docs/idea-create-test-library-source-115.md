# Create Test 라이브러리 선택 소스 점검

2026-12-05. P0-SCREEN-038의 추가 소스 구현 기록. 원본·설치본 동일 입력 수락 결과가 아니다.

## 요구와 기존 중단 지점

[IntelliJ IDEA 2026.3 Create tests](https://www.jetbrains.com/help/idea/create-tests.html)는 Create Test 대화창에서 Testing library, 클래스명, 위치, 메서드, fixture를 선택한다고 설명한다. [공식 TestNG 안내](https://www.jetbrains.com/help/idea/testng.html)는 Maven·Gradle의 TestNG 의존성과 테스트 생성을 다룬다.

기존 Rocketbrain은 직접 JUnit 5 의존성 하나만 인정했다. TestNG 의존성이 이미 선언된 가져온 Java 모듈에서도 대화창을 열기 전에 중단되었고, 대화창의 Testing library는 고정 문구였다.

## 추가한 소스 범위

- 가져온 Maven POM의 직접 `test` 의존성과 일반 Gradle 빌드 파일의 직접 리터럴 `testImplementation`에서 JUnit 5·TestNG를 관찰한다. 관찰된 것만 대화창 목록에 표시하고 선택을 미리보기와 생성 요청에 전달한다.
- TestNG 선택 시 `@Test`, `@BeforeMethod`, `@AfterMethod`와 TestNG `Assert.fail`을 사용한다. 선택한 클래스명·패키지·메서드를 실제 생성 파일에 반영한다.
- 미리보기는 파일을 쓰지 않는다. Cancel은 세션을 버리고, 적용 오류는 대화창에 표시한다. 기존 파일 덮어쓰기와 검토 후 빌드 변경 차단은 유지한다.
- 미선언 라이브러리, 계산식 Gradle 좌표, 버전 카탈로그·간접 의존성, 누락 라이브러리 Fix, JUnit 3/4, Kotlin 테스트 소스는 이 소스 범위에 포함하지 않았다. Gradle `test` 작업의 TestNG 실행 설정도 이 변경에서 검사하지 않았다.

`test/java-create-test.test.js`와 `test/desktop-workbench.test.js`에서 Maven/Gradle TestNG 모델, 라이브러리 선택, 파일 생성, 취소, 미선언 선택 오류, 적용 오류 후 열린 대화창을 확인했다. Windows 잠금 중 원본·설치본 입력은 수행하지 않았고 P0-SCREEN-038의 설치본 수락 게이트는 승격하지 않았다.
