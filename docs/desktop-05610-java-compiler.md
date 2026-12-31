# 0.561.0 Java Compiler 페이지

`Settings > Build, Execution, Deployment > Compiler > Java Compiler`가 IntelliJ IDEA 2026.3처럼 동작한다. 지금까지는 모양만 있었다. 값은 프로젝트의 `.idea/compiler.xml`에 IntelliJ IDEA와 같은 형식으로 저장되고, 다음 빌드부터 쓰인다.

## 페이지

- `Use compiler`는 Javac과 Eclipse 가운데 고른다. 고르면 아래 묶음이 그 컴파일러의 것으로 바뀐다. 두 묶음의 값은 따로 저장된다.
- `Project bytecode version`은 프로젝트 전체의 바이트코드 버전이다. `Same as language level`이면 모듈의 언어 수준을 따른다.
- `Per-module bytecode version`과 `Override compiler parameters per-module`의 `+`는 모듈을 고르는 창을 연다. Ctrl과 Shift로 여러 개를 고른다. 오른쪽 칸에서 바로 고친다. `Alt+Insert`로 넣고 `Alt+Delete`로 뺀다.
- 페이지를 연 뒤 다른 곳에서 파일이 바뀌었으면 Apply는 덮어쓰지 않고 알린다. 이 페이지가 모르는 설정은 파일에 그대로 남는다.

## 빌드

- 바이트코드 버전, 디버깅 정보, `-parameters`, `-g`, `--enable-preview`는 클래스 파일에 나타난다. 바뀐 모듈은 다음 빌드에서 전부 다시 컴파일하고, 빌드 창에 그 이유가 나온다.
- 빌드 창의 경고는 이 설정을 따른다. 처음에는 사용 중단된 것과 제거 예정인 것의 사용을 알린다. `Report use of deprecated features`를 끄면 제거 예정인 것만 남는다. `-Xlint`의 종류를 적으면 그 경고가 나온다.
- 이 경고는 빌드 창에만 나온다. 편집기와 Problems는 검사 프로필을 따르므로 같은 것이 두 번 보이지 않는다. 바뀐 것이 없어 아무것도 컴파일하지 않은 빌드는 경고를 다시 적지 않는다.
- 일부만 다시 컴파일한 빌드에도 프로젝트의 다른 파일에 있는 경고가 함께 나온다. 원본은 그 빌드가 컴파일한 파일의 경고만 적는다.
- `-Werror`가 있으면 경고가 있는 빌드는 오류로 끝난다.
- 알 수 없는 매개변수, 언어 수준보다 낮은 버전, 모듈의 JDK보다 높은 버전은 컴파일하지 않고 모듈마다 이유를 한 줄로 적는다.
- 편집기에는 보이지 않는 오류로 빌드가 끝나면 그렇다고 적는다. 열린 파일은 JDK 전체를 기준으로 검사하고, 빌드는 컴파일할 버전을 기준으로 검사하기 때문이다.

## Maven과 Gradle

- Maven 모듈의 버전과 모듈별 매개변수는 `pom.xml`이 정한다. 페이지에서 고른 것은 `pom.xml`이 바뀔 때까지만 쓴다. 프로젝트 전체의 상자와 매개변수는 Maven 모듈에도 쓰인다.
- Gradle 모듈은 목록에 나오지 않는다. 그 옵션은 `build.gradle`에 적는다.

## 원본과 다르거나 확인하지 못한 것

- Rocketbrain은 Javac을 골라도 Java 엔진의 컴파일러로 컴파일한다. 그래서 `Use compiler from module target JDK when possible`, `Proceed on errors`, ECJ 경로는 값만 보이고 바꿀 수 없다. Groovy-Eclipse는 고를 수 없다.
- javac는 알지만 엔진이 쓰지 않는 매개변수(`-encoding`, `-proc` 등)는 빌드 창에 이름을 적고 넘어간다. 경고의 글은 엔진의 것이다.
- `divzero`나 `try`처럼 엔진에 대응하는 검사가 없는 `-Xlint` 종류는 받아들이지만 경고는 나오지 않는다.
- Eclipse를 고르고 언어 수준 25로 빌드하면 원본은 묶인 컴파일러가 오래되어 실패했다. Rocketbrain은 빌드한다.
- 8보다 낮은 버전은 목록에 있고 저장도 되지만, 빌드는 이유를 적고 멈춘다.
- 원본의 표에서 칸을 고치는 방식(두 번 누르기)과 달리 한 번 누르면 바로 고칠 수 있다.

## 설치본 확인

이 버전은 0.562.0과 함께 묶어 공개한다. [Windows x64 빌드 52878697455](https://github.com/Fenrindale/Rocketbrain/actions/runs/52878697455)의 격리 설치본에서 **17건**을 확인했다. 화면의 값과 `.idea/compiler.xml`, 바꾼 선택이 실제 클래스 파일에 쓰인 것, 빌드 창의 사용 중단 경고, 모르는 매개변수로 멈추는 빌드, 처음 값으로 되돌리기를 검사했다.
