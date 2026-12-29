# Desktop 0.518.0 · Java 문자열에서 SQL, JSON, RegExp 편집

Java 문자열이나 텍스트 블록 안에 캐럿을 두고 `Alt+Enter` → **Inject language or reference**를 선택한다. 캐럿 아래에 뜬 목록에서 `JSON`, `RegExp`, `SQL` 중 하나를 고른다. 이름을 입력하면 후보가 줄어든다. `Esc`는 입력한 검색어를 지우고, 검색어가 없으면 목록을 닫는다.

```java
//language=JSON
String data = "{\"ok\":true}";
```

선택한 언어는 위 예시처럼 선언이나 호출 바로 위에 같은 들여쓰기의 주석으로 남는다. `Ctrl+Z` 한 번으로 주석 추가를 취소할 수 있다. 나중에 지우려면 문자열 안에서 `Alt+Enter` → **Uninject language or reference**를 선택한다. 기존의 `// language=SQL`도 인식한다.

## 색상과 완성

- SQL: `Ctrl+Space`로 키워드와 별칭을 완성한다. 작업 공간의 SQL 분석에 쓰는 표·뷰·열 정보가 있으면 해당 이름도 제안한다. Java 파일의 실제 실행 환경과 다른 데이터 소스일 수 있다. 완성을 요청해도 데이터베이스에 접속하거나 문장을 실행하지 않는다.
- JSON: 속성 이름과 값, 숫자를 구분한다. 값 위치에서 `true`, `false`, `null`을 제안한다.
- RegExp: 문자 클래스, 반복 기호와 이스케이프를 구분한다. Java 소스에 `\\`를 입력한 뒤 `Ctrl+Space`를 누르면 `\d`, `\w`, `\p{L}` 등을 제안한다. 선택한 문자는 Java 문자열에 맞게 이스케이프한다.

`JdbcTemplate` 등 지원하는 Spring JDBC 호출, JPA `EntityManager.createNativeQuery`, Spring Data의 네이티브 쿼리 및 `@NamedNativeQuery`는 선언과 인수를 확인할 수 있으면 SQL을 자동으로 인식한다. `java.util.regex.Pattern.compile`과 `Pattern.matches`의 첫 인수도 자동으로 인식한다. 자동 인식된 문자열에는 지울 주석이 없다. SQL처럼 보이는 일반 문자열은 직접 지정한다. JPQL의 엔티티·필드 완성과 SQL 이름 변경에서 사용하는 판단 기준은 유지한다.

## 조각 편집과 제한

`Alt+Enter` → **Edit JSON Fragment** 등으로 Java 이스케이프를 풀어 옆 편집기에서 고친다. **Review and Apply Embedded Source Edit**로 차이를 검토해 **Apply Edit**를 누른다. 원본이나 검토한 내용이 바뀌면 다시 연다. 작성 중인 JSON도 열 수 있으며 적용 전에 구문을 검사한다. SQL과 JSON 텍스트 블록을 이 경로에서 변경하면 기존 조각 편집기의 규칙에 따라 일반 문자열로 바뀐다.

신뢰한 작업 공간의 로컬 Java 파일에서 동작한다. 파일은 256 KiB와 토큰 24,000개까지, 조각은 해석한 문자열 기준 16,384자까지 읽는다. 한 파일에서 처음 찾은 후보 256개와 색상 범위 5,000개까지 처리한다. 소스 위치가 불확실한 유니코드 이스케이프, 동적으로 조립한 SQL, 한 줄에 여러 문자열이 있어 지정 대상이 모호한 경우에는 일부 동작을 제공하지 않는다. 리터럴끼리 연결한 SQL은 색을 표시하지만 연결 부호를 건너뛰는 완성과 전체 조각 편집은 제공하지 않는다.

격리한 IntelliJ IDEA 2026.3에서 필드와 메서드 인수의 JSON 지정·해제, 한 번의 실행 취소, 정규식 자동 인식 메뉴를 관찰했다. 해당 설치의 언어 목록에는 SQL이 없어 SQL 주입 동작은 원본과 대조하지 못했다. 이 버전의 선택 목록은 위 세 언어로 한정한다. 주입 규칙 설정과 자동 인식 해제는 지원하지 않는다.

## 검증

소스 회귀 시험 102건 중 **100건**이 통과했다. 기본 실행에서 건너뛴 Spring 연동 시험은 별도 환경에서 실행했다. 기존 JDK와 Spring Boot 4.1.2·Spring JDBC 7.0.10을 사용해 Java 문자열을 다시 인코딩한 뒤의 출력 1건, MySQL·MariaDB에서 이름을 바꾼 뒤의 동작 2건을 확인했다.

첫 Windows 빌드는 Playwright가 없는 실행기에서 화면 시험 4건이 실패했다. 브라우저 실행 환경이 없을 때만 해당 시험을 건너뛰도록 수정했다. 로컬 격리 Chromium에서는 4건 모두 통과했다.

Windows x64 [빌드 52595080463](https://github.com/Fenrindale/Rocketbrain/actions/runs/52595080463)를 격리 설치해 **21건**을 확인했다. 목록 검색과 `Esc` 두 단계 취소, JSON 주석 추가·실행 취소·제거와 캐럿 위치, JSON·정규식·SQL 완성, Spring JDBC 호출과 네이티브 쿼리의 SQL 완성을 확인했다. 조각 편집은 JSON을 열고 값을 변경한 뒤 Java 문자열의 따옴표를 다시 이스케이프한 미리 보기까지 검사했다. 설치본에서 원본에 적용하는 마지막 단계는 확인하지 않았다.

주 메뉴는 0.517.0과 일치했다. Java는 활성 429행·비활성 98행, Database는 활성 260행·비활성 66행이다. Java의 **Code → Convert Java to Kotlin**은 화면에서 접근할 수 없어 비활성으로 집계했다.
