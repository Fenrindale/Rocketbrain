# 0.587.0 빌드에서 뺄 파일과 애너테이션 프로세서

`Settings > Build, Execution, Deployment > Compiler`와 그 아래 `Annotation Processors`, `Excludes`, `Validation`이 동작한다. 값은 IntelliJ IDEA와 같은 파일에 같은 형식으로 저장하므로 두 프로그램이 한 프로젝트를 번갈아 써도 된다. 화면과 파일은 IntelliJ IDEA 2026.3에서 확인한 대로다.

| 파일 | 담는 것 |
| --- | --- |
| `.idea/compiler.xml` | 리소스 무늬, 뺄 파일과 폴더, 프로세서 프로필 |
| `.idea/workspace.xml` | 출력 폴더 비우기, 자동 빌드 |
| `.idea/misc.xml` | 검증에서 뺄 파일과 폴더 |

처음 값과 같은 것은 적지 않고, 파일에 있던 다른 내용은 그대로 둔다. 페이지를 연 뒤 다른 곳에서 같은 값을 바꿨으면 덮어쓰지 않고 알린다.

## Compiler

- **Resource patterns**: `!`로 시작하는 이름 무늬에 맞는 파일은 출력 폴더로 복사하지 않는다.
- **Clear output directory on rebuild**: 끄면 전체 빌드가 출력 폴더의 다른 파일을 지우지 않는다.
- **Build project automatically**: 저장할 때마다 바뀐 것을 컴파일한다. 아무도 고르지 않은 프로젝트에서는 켜져 있다. 원본은 꺼진 상태로 시작한다.

## Excludes

- `Add`는 `File…`과 `Folder…`를 고르게 한다. 폴더는 `Recursively`를 켠 채 들어가고, 끄면 그 폴더의 파일만 빼고 아래 폴더는 그대로 컴파일한다.
- 뺀 파일은 클래스를 만들지 않고, 그 파일을 쓰는 다른 클래스는 오류가 된다.
- 엔진이 빌드하는 모듈에 적용한다. Maven 모듈도 그렇다. Gradle이 하는 빌드에는 쓰이지 않는다.

`Build` 창에서 파일이나 문제를 오른쪽으로 눌러 `Exclude from Compile`, `Exclude from Validation`을 고르면 묻지 않고 바로 목록에 넣는다. 보이던 빌드 결과는 그대로이고 다음 빌드부터 빠진다.

## Annotation Processors

왼쪽은 프로필과 그 모듈이고 오른쪽은 고른 프로필의 값이다. 모듈 줄을 고르면 그 모듈이 속한 프로필의 값이 보인다.

- `Add`로 프로필을 만들고 `Move to`로 모듈을 옮긴다. 프로필을 지우면 모듈은 `Default`로 돌아간다.
- **Enable annotation processing**을 켜면 프로세서가 빌드와 편집기에서 돈다.
- 프로세서는 클래스 경로에서 찾거나 `Processor path`에 적은 JAR에서 찾는다. 경로는 `;`로 나눈다.
- 이름을 적으면 그 이름이 없는 프로세서 JAR는 쓰지 않는다. 적지 않으면 모두 쓴다.
- 만들어진 소스는 모듈의 출력 폴더나 content root 아래의 폴더로 간다. 옵션을 바꾸면 전체를 다시 컴파일한다.

Maven과 Gradle 모듈의 프로세서는 빌드 파일이 정한다. 그래서 읽기 전용 프로필 아래에 보인다. Maven 모듈은 `Move to`로 꺼진 프로필에 옮겨 프로세서를 끌 수 있다.

## Build 창의 글

- 오른쪽 메뉴에 `Compare with Clipboard`와 `Fold Lines Like This`가 있다.
- 콘솔에서 접는 줄은 여기에서도 접힌다. 접힌 자리를 누르면 펴진다.

## 공유 실행 구성의 모듈

`.run`과 `.idea/runConfigurations`의 파일이 모듈을 Maven의 `artifactId`나 Gradle 소스 세트 이름(`shop.web.main`)으로 부르면, 폴더 이름이 달라도 그 모듈로 실행한다. 저장할 때 파일의 모듈 이름은 그대로 둔다. 같은 이름의 모듈이 둘이면 고르지 않는다.

## 원본과 다른 것

- 프로필 목록은 처음부터 이름이 보일 만큼 넓다. 원본은 아주 좁게 시작하고 사용자가 넓힌다.
- 프로필 목록의 가지를 접을 수 없다.
- 원본의 `Excludes`는 `Add`에서 바로 Windows 파일 창을 연다. 여기서는 파일인지 폴더인지 먼저 고른다.
- 뺀 파일은 편집기에서도 프로젝트 밖의 파일이 된다. 원본은 편집기에서 계속 프로젝트의 파일로 다룬다. 아이콘의 작은 x 표시도 없다.
- 리소스 무늬는 빌드 도구가 없는 모듈에만 적용한다. `!`가 없는 무늬와 폴더가 든 무늬는 쓰지 못하고, 그 사실을 빌드 기록에 적는다. 무늬를 바꾸지 않은 프로젝트에서는 `.kt`처럼 원본이 거르는 파일도 복사된다.
- 이름을 적은 JAR에 프로세서가 여럿이면 모두 돈다.
- 한 폴더를 함께 쓰는 모듈들은 엔진에서 한 프로젝트가 되어, 프로세서가 켜진 첫 프로필을 함께 쓴다.
- 자동 빌드의 `Auto-build` 창은 없다. 문제는 `Problems`에 나온다.
- 다음 줄은 파일에 적힌 값을 보여 주지만 바꿀 수 없다: not-null 검사 코드, 의존성이 바뀔 때의 다시 빌드, 병렬 컴파일, 빌드 프로세스의 힙 크기와 VM 옵션, `--processor-module-path`, `-proc:only`, `Validate on build`.

## 확인하지 못한 것

- 원본에서 프로그램이 도는 동안의 자동 빌드
- 원본에서 Maven·Gradle 프로젝트를 열었을 때의 프로필
- 원본의 `Compare with Clipboard` 결과

## 설치본 확인

[Windows x64 빌드 53159234061](https://github.com/Fenrindale/Rocketbrain/actions/runs/53159234061)의 격리 설치본과 실제 Java 엔진에서 **38건**을 확인했다. Build 창에서 빼는 파일, `Annotation Processors`, `Excludes`, `Validation`, `Compiler` 페이지가 `.idea`에 쓰는 글, 그 값으로 하는 다음 빌드를 검사했다. Windows의 파일 고르는 창은 열지 않았다.

함께 묶어 공개하는 0.583.0부터 0.586.0까지 더하면 **181건**이다. 위의 건수는 모두 이 빌드에서 확인한 것이다.

주 메뉴의 순서, 이름, 단축키와 활성 상태는 0.582.0과 일치했다. Java는 활성 429행·비활성 98행, Database는 활성 260행·비활성 66행이다. 화면에서 도달할 수 없었던 Java의 **Convert Java to Kotlin**은 비활성으로 기록했다.

0.585.0의 전체 회귀에서는 시험 둘이 이 컴퓨터가 바쁜 동안 실패했다. 하나는 30초 시간 초과, 하나는 임시 폴더의 파일 이름을 바꾸지 못한 것이었고, 두 시험 파일을 따로 돌렸을 때는 모두 통과했다.
