# Gradle 모델 실패 시 Java 소스 인덱스

Gradle 모델 가져오기가 실패하면, 사용자가 확인한 Java 소스 루트만 별도 JDT 프로젝트로 읽는 복구 경로다. `settings.gradle`의 정적 선언과 기본 `src/main/java`, `src/test/java` 경로를 검토한다. 사용자가 `Index Java Sources`를 선택한 뒤 Rocketbrain 앱 데이터에 Eclipse `.project`와 `.classpath`를 만들고, `linkedResources`의 `locationURI`로 원본 소스를 참조한다. 원본 저장소에 복구용 메타데이터를 작성하지 않는다. 캐시 경로가 원본으로 연결된 경우 생성 전에 거부한다. 별도 JDT 시작이 실패하면 저장 기록을 지우고 일반 Gradle/Maven 가져오기 설정으로 main JDT를 다시 시작한다. 분리 버튼은 별도 JDT 세션을 종료하고 앱 데이터의 인덱스를 제거한다. 저장된 인덱스는 같은 작업공간의 다음 실행에서 복원한다.

원본 Gradle 루트를 작업공간으로 연 일반 JDT 세션은 Gradle import가 활성화된 경우 `.project`, `.settings`, `.gradle`을 원본에 만들 수 있었다. 따라서 복구 모드에서는 일반 JDT 세션의 Gradle/Maven 자동 import를 끄고, 소스 인덱스 전용 JDT 세션의 작업공간을 **캐시 프로젝트 하나**로 제한한다. 이미 사용자가 실행한 이전 Gradle import가 만든 파일을 이 경로가 되돌리지는 않는다. 인덱스를 분리하고 일반 Gradle import로 돌아가는 동작은 별도 확인을 받는다.

복제로 열린 프로젝트에서 Gradle 동기화가 실패한 경우 Java Projects에는 `Java source index active`를 표시한다. 이 상태를 Gradle import 완료로 바꾸지 않으며, `Detach Source Index`를 누른 뒤에만 일반 모델 가져오기 재시도를 제시한다.

## 확인된 범위

- 합성 Gradle `app`/`core` 두 모듈에서 단일 캐시 Eclipse 프로젝트의 링크된 Java 소스 루트 2개를 JDT가 인식했다.
- 원본 `app` 호출 파일만 연 상태에서 `Ctrl+클릭`에 대응하는 JDT definition 요청이 열지 않은 원본 `core` 선언 파일 URI를 반환했다.
- 캐시 프로젝트만 JDT 작업공간으로 둔 시험에서 요청 전후 원본 디렉터리의 파일 목록과 SHA-256이 같았다. 공개 통합 시험도 같은 조건을 검사한다.
- Gradle import가 활성화된 원본 작업공간 JDT + 캐시 동적 추가는 정의 이동은 성공했으나 원본에 Gradle/Eclipse 메타데이터가 생성됐다. 이 조합은 제품의 복구 경로에 사용하지 않는다.
- 별도 JDT 시작 실패를 주입한 시험에서 main JDT의 Gradle/Maven import 설정이 `사용 → 중단 → 사용` 순서로 복구되고, 저장된 fallback 기록이 제거됐다. 캐시 접합점이 원본으로 향하는 시험은 파일을 만들기 전에 실패했다.

## 정확도 경계

이 경로는 **Java 소스 선언 이동용**이다. Gradle의 동적 모듈 선언, 사용자 정의 source set, 생성 소스, 외부 JAR, 의존성 버전, annotation processor, 리소스·테스트 범위, 빌드·실행 결과는 정적 소스 인덱스로 확인되지 않는다. 단일 Eclipse 프로젝트로 여러 Gradle 모듈을 읽으므로 실제 모듈별 classpath와 가시성도 재현하지 않는다. 중복 클래스와 오버로드가 있는 호출은 실제 Gradle 모델 결과와 다를 수 있다. 이 복구 성공을 Gradle 프로젝트 가져오기 완료나 IntelliJ 동등성으로 계산하지 않는다.

비공개 Enterprise 검증 사본에서도 별도 JDT 세션으로 같은 모듈의 실제 호출에서 열지 않은 선언으로 이동했다. 시험 전후 원본 5,771개 파일의 목록과 SHA-256은 일치했다. 실제 교차 모듈 호출 좌표를 찾지 못해 그 범위의 정의 이동은 **미검증**이다. 원본 IntelliJ/설치본의 Ctrl+클릭 화면 비교도 Windows 잠금 해제 후 별도로 검증해야 한다. 비공개 프로젝트 파일과 인증 정보는 공개 시험·문서에 포함하지 않는다.
