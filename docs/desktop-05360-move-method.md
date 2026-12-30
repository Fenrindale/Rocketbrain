# Desktop 0.536.0 · Java 인스턴스 메서드 이동

편집기에서 인스턴스 메서드의 이름에 커서를 두고 **F6**을 누른다. **Move Instance Method**의 왼쪽 목록에서 메서드를 받을 객체를 고른다. 오른쪽 **Visibility**의 기본값은 **Escalate**이다. 이동한 메서드가 있는 파일을 열려면 **Open in editor**를 켠다.

예를 들어 `Source.total(Target target, int value)`이 `target.base() + value`를 반환한다면 `Target target`을 선택한다. **Preview**에는 `target.base()`의 `target`과 `Source` 안의 `total(new Target(), 40)` 호출이 표시된다. **Refactor**로 적용하면 `Target`에 `total(int value)`이 생기고 호출은 `new Target().total(40)`이 된다.

## 지원 범위

- 신뢰한 로컬 Java 프로젝트에서 저장한 두 `public final` 클래스가 같은 패키지에 있어야 한다. 첫 매개변수나 `private final` 필드 중 메서드에서 사용하는 대상 객체를 고른다.
- 기존 이동 검사가 지원하는 공개 메서드와 호출만 옮긴다. 객체 초기화, 상태 변경 순서, Java 엔진이 보고한 호출과 대상, 이동 전후 컴파일 결과를 검사한다. 외부 호출, 오버로드, 상속과 애너테이션 등 검증 범위를 벗어나는 경우는 진행할 수 없다.
- **Escalate**에서 공개 범위를 유지한다. 별도 가시성 지정은 비활성 상태다. 일부 참조를 제외하거나 검토 중 소스·프로젝트·클래스 경로가 바뀌면 적용하지 않는다.

## 검증

격리한 IntelliJ IDEA 2026.3에서 `Source.total`의 F6 창과 목록 초점, 기본 가시성과 **Open in editor** 상태를 확인했다. **Preview**에서 한 파일의 두 참조를 확인하고 **Refactor** 후 두 클래스의 선언과 호출을 대조했다. 필드 선택, 직접 지정한 가시성과 충돌 처리는 원본에서 확인하지 않았다.
