# Desktop 0.327.0 타입을 바꾸는 리팩토링

Refactor 메뉴에서 꺼져 있던 Type Migration…, Use Interface Where Possible…, Migrate Packages and Classes를 켰다. 앞의 둘은 편집기의 Refactor This와 오른쪽 클릭 메뉴에서도, Use Interface Where Possible…은 Project 창의 클래스 파일에서도 쓸 수 있다.

## 원본 기록

IntelliJ IDEA 2026.3에서 창과 미리보기를 열어 크기, 항목, 처음 값, 바뀌는 자리를 적었다. 기록은 `_local/qa-0326/observed.md`, 그림은 `orig-idea/pages-0326`에 있다. 미리보기는 모두 Cancel로 닫았고 Migrate, Refactor, Run, Save는 누르지 않았다. 그래서 바뀐 코드의 모양은 원본에서 보지 못했다.

## 바꾼 것

| 행 | 하는 일 |
| --- | --- |
| Type Migration… (Ctrl+Shift+F6) | 필드, 변수, 매개변수, 메서드의 타입을 바꾸고 그 값을 받는 선언까지 따라가며 바꾼다. |
| Use Interface Where Possible… | 클래스 이름을 쓴 자리 가운데 인터페이스나 윗 클래스로 충분한 곳을 바꾼다. |
| Migrate Packages and Classes | 옛 이름과 새 이름의 표로 패키지와 클래스를 옮긴다. JavaFX (8 -> 9), JUnit (4.x -> 5.0), 직접 만든 표를 쓴다. |

### Type Migration 미리보기

Find 창에 탭이 하나 생긴다. 왼쪽에는 타입이 바뀌는 선언이 나무로 나오고, 오른쪽에는 고른 선언이 바뀌는 까닭이 나온다. 아래에는 새 타입이 맞지 않는 자리가 편집기와 함께 나온다. 행은 Delete로 빼고 Insert로 다시 넣는다. F4는 그 선언을 연다. 아래 단추는 Migrate, Cancel, Rerun Type Migration이다.

### 함께 고친 것

- 이름 없는 클래스와 메서드 안의 클래스에서 쓴 지역 변수를 Java 엔진이 빠뜨렸다. 이제 사용처 찾기와 Rename에 모두 들어간다. 이름 없는 클래스의 필드는 엔진이 선언만 바꿨다. 이제 쓴 자리도 바뀐다.
- 앱을 닫을 때 Java 엔진이 끝까지 저장하지 못하면 그 사이에 생긴 파일을 다음 실행에서 찾지 못했다. 이제 그런 때에는 소스 색인을 다시 읽는다.
- Find 창의 나무에서 고른 행이 가려져 있으면 보이는 곳으로 올라온다.

## 스스로 정한 것

- 원본의 미리보기 나무는 이름이 빈 채로 "of demo.Types"만 보인다. 여기서는 앞에 이름을 적는다.
- 행 하나를 빼면 그 아래 행도 빠진다. 다시 넣으면 그 위의 행도 들어온다.
- 미리보기 없이 Refactor를 누르면 맞지 않는 자리를 Problems Detected 창에 먼저 보인다.
- 새 타입은 긴 이름으로 적어도 되고 짧은 이름으로 적어도 된다. 필요한 import는 넣는다.
- 패키지 옮기기의 표는 설정 `rocketbrain.java.migrationMaps`에 남는다. 두 표의 내용과 설명은 직접 적었다.

## 원본과 다른 점

- int를 long으로 바꿀 때 원본은 `setCount(getCount() + 1)`의 매개변수를 빠뜨린다. 여기서는 함께 바꾼다.
- int를 String으로 바꿀 때 처음 값 `= 2`와 `count * 2`도 맞지 않는 자리로 보인다. 원본은 네 자리만 보였다.
- record의 성분과 이름 뒤에 대괄호를 쓴 배열(`int many[]`)의 타입은 바꾸지 않고 까닭을 알린다.
- 미리보기 메뉴의 Local History와 Git, 범위 옆의 … 단추, 도움말은 꺼져 있다.
- Extract Interface와 Extract Superclass의 "Rename original class and use … where possible"은 아직 꺼져 있다.
- 오른쪽 클릭 메뉴의 Migrate Packages and Classes 하위 메뉴는 원본에서 열리지 않아 주 메뉴의 행을 그대로 썼다.

## 시험

- `test/java-type-migration.test.js`, `test/java-type-windows.test.js`: 따라 바뀌는 선언, 맞지 않는 자리, 두 창의 처음 값, 미리보기에서 뺀 행.
- `test/desktop-type-migration.test.js`: 미리보기 탭의 배치와 단추.
- `test/java-package-migration.test.js`, `test/desktop-migration-maps.test.js`: 패키지 옮기기와 그 창.
- 예제 클래스 세 개의 선언을 여러 타입으로 바꾸고 JDK 20으로 컴파일했다. 1,038가지 가운데 421가지는 그대로 컴파일됐고, 616가지는 미리 알린 자리 때문에 컴파일되지 않았다. 한 가지는 알리지 못했다. `Object`를 `Person`으로 바꾼 뒤의 `instanceof Person known`인데, Java 21부터는 오류가 아니다.
- 같은 예제를 JDT LS 1.63 엔진으로도 바꿔 시험용 이름 풀이와 결과를 견줬다.

## 설치본 결과

설치한 0.327.0(커밋 03b4c76e)에서 시험용 프로젝트로 확인했다. 실행한 것은 모두 Ctrl+Z 한 번으로 되돌아갔고, 끝난 뒤 클래스가 처음 글과 같았다.

- Type Migration: 필드에서 Ctrl+Shift+F6으로 열어 int를 long으로 바꿨다. 미리보기 탭에서 행 하나를 빼면 그 선언은 그대로 남는다.
- Use Interface Where Possible: 주 메뉴에서 열어 실행했다. 프로젝트 트리의 행은 창을 여는 것까지, Refactor This는 목록에 있는 것까지 보았다.
- Migrate Packages and Classes: 새 표를 만들어 저장하고 실행했다. import와 긴 이름과 짧은 이름이 함께 바뀐다. Remove를 누르면 표와 메뉴 행이 없어진다.
- JavaFX와 JUnit 표는 메뉴에 있는 것만 보았고 실행하지 않았다.
- 주 메뉴의 켜진 행은 Java 390개(꺼짐 130), Database 247개(꺼짐 72)다. 839행 가운데 637행, 75.9%다. 0.326.0에서는 385개와 247개였다.

시험을 한꺼번에 돌렸을 때 5,478개가 통과하고 494개는 조건이 맞지 않아 건너뛰었다. 하나는 시간이 넘어 실패했고, 그 파일만 따로 돌리면 통과한다.
