# Desktop 0.523.0 · Java 접근자와 익명 클래스 접기

Java 모드의 **Settings → Editor → General → Code Folding → Java**에서 파일을 처음 열 때의 표시를 선택한다. 설정을 바꾸거나 접은 부분을 펼쳐도 Java 소스는 그대로다.

## Simple property accessors

기본값은 꺼짐이다. 켜면 `return count;`, `return this.ready;`처럼 필드 한 개를 읽는 getter와 `this.count = count;`처럼 전달받은 값을 그대로 대입하는 setter의 본문이 `{...}`로 접힌다. `is`로 시작하는 메서드는 `boolean`을 반환해야 한다. 비교식, 계산, 상수, 메서드 호출은 이 설정으로 접지 않는다.

**One-line methods**가 켜져 있고 한 줄에 들어가면 본문이 보이는 한 줄 표시가 우선한다. 접근자만 접으려면 **One-line methods**를 끄고 **Simple property accessors**를 켠다.

## "Closures" (anonymous classes implementing one method, before Java 8)

기본값은 켜짐이다. Java 7 모듈에서 다음과 같이 작성한 코드를 예로 든다.

```java
Runnable later = new Runnable() {
    @Override
    public void run() {
        refresh();
    }
};
```

한 줄에 들어가면 `Runnable later = () → { refresh(); };`로 보인다. 여러 줄이면 선언과 닫는 중괄호를 따로 접어 본문을 그대로 보여 준다. 양쪽 중 한 곳을 펼치면 두 곳이 함께 열린다. `new Thread(new Runnable() { … }).start();`와 같은 인수에서는 화살표 앞에 `(Runnable)`도 표시한다. `Comparator`는 매개변수 이름을 표시한다. Java 8 이상에서는 기존 익명 클래스 선언을 유지한다.

## 범위와 검증

격리한 IntelliJ IDEA 2026.3에서 같은 코드를 Java 7과 8 모듈로 비교하고 접근자와 한 줄 메서드 설정의 우선순위를 확인했다. 원본에서 **One-line methods**를 꺼도 Java 7의 짧은 클로저는 한 줄로 표시됐다.

Rocketbrain은 신뢰한 로컬 작업 영역에서 `.iml`의 소스 폴더와 언어 수준을 읽는다. 모듈이 프로젝트 설정을 상속하면 `.idea/misc.xml`의 명시적인 수준을 확인한다. Java 3~7 표기는 접기에만 사용하며 컴파일러의 지원 범위는 그대로다. Maven·Gradle 또는 별도 Eclipse 설정이 있는 모듈, 모호한 모듈, 원격 파일, 50,000줄 초과 문서에는 이 클로저 표시를 적용하지 않는다. 모듈 설정을 수정한 뒤에는 창을 다시 열어 확인한다.

토큰으로 식별 가능한 단순한 선언만 처리한다. 빈 생성자로 만든 `Runnable`, `Comparator`, `Callable`, `ActionListener`, 일부 `Object` 메서드와 같은 파일에 앞서 선언한 단순한 단일 메서드 인터페이스를 지원한다. 별도 필드, 여러 메서드, 빈 본문, 선언부 주석이나 복잡한 매개변수가 있으면 익명 클래스를 유지한다. 클래스 범위는 512줄, 선언부는 2,048자, 매개변수는 16개, 표시 문구는 256자까지다. 접근자와 익명 클래스의 실제 타입은 컴파일러로 확인하지 않는다.

소스 회귀는 접기 89건과 설정 1건이 통과했다. P0·소스 기여 검사 4건도 통과했다. 고정 Code OSS 편집기에서 두 부분을 함께 펼치고 다시 접는 동작, 캐럿이 선언부에 있는 경우, 문장을 편집했을 때의 표시, 선언 변경으로 자격을 잃은 접기 해제와 원문 보존을 확인했다.

[Windows x64 빌드 52639497493](https://github.com/Fenrindale/Rocketbrain/actions/runs/52639497493)의 격리 설치본 **23건**을 확인했다. 세 설정의 기본값과 우선순위, 단순 접근자, Java 8의 익명 클래스 유지, Java 7의 화살표 표시와 양쪽 함께 펼치기, 다시 접기, **Expand All**, 설정 해제를 검사했다. 각 파일에서 편집기 문서와 저장 상태가 그대로 유지됐다.

주 메뉴의 순서·이름·단축키·활성 상태는 0.522.0과 일치했다. Java는 활성 429행·비활성 98행, Database는 활성 260행·비활성 66행이다. 화면에서 실행할 수 없었던 Java의 **Convert Java to Kotlin**은 비활성으로 집계했다.
