# Desktop 0.533.0 · Project 트리에서 Java 클래스를 다른 클래스 안으로 이동

Java 모드의 **Project**에서 옮길 클래스 하나를 선택하고 `F6`을 누른다. **Make inner class of**를 선택한 뒤 `Shift+Enter`나 **…**로 **Choose Class**를 열고 대상을 고른다. **To package**로 돌아가면 앞에서 고른 패키지와 폴더가 유지된다.

**Preview**로 파일별 참조를 확인한 후 **Refactor**를 누른다. 주석·문자열과 텍스트 검색을 따로 켜고 끌 수 있다. **Open in editor**를 켜면 작업이 끝날 때 대상 파일을 연다. 편집기에 다른 파일이 열려 있어도 처음 선택한 행을 기준으로 이동한다.

[편집기의 중첩 클래스 이동](desktop-05320-make-inner-class.md)과 같은 범위에서 동작한다. 소스 폴더 한 곳의 같은 패키지에서 저장된 두 최상위 클래스를 사용한다. 프로젝트나 신뢰 상태가 바뀌거나, 이동할 파일이 교체되거나, 선택한 소스 폴더가 빌드 생성물 폴더로 바뀌면 중단한다. 여러 행 선택, 드래그, 붙여넣기와 Database 모드의 파일 이동은 기존 방식으로 처리한다.

## 검증

격리한 IntelliJ IDEA 2026.3의 Project 트리에서 `shop.Parcel`을 선택하고 `F6`으로 이동 창을 열었다. `shop.Order`를 고른 뒤 미리 보기에서 세 파일의 참조 여섯 곳을 확인했다. 적용 후 `Parcel.java`가 삭제되고 `Order` 안에 `public static final class Parcel`이 추가됐다. 외부 두 파일의 생성자·반환형·필드·매개변수와 import 변경도 확인했다.
