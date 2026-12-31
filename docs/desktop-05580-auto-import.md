# 0.558.0 Java 자동 import

IntelliJ IDEA 2026.3의 **Settings ▸ Editor ▸ General ▸ Auto Import**에서 Java 부분이 모두 동작한다. 지금까지는 **Classes** 안내와 완성에 나올 정적 멤버 목록만 쓰였고 나머지는 보기만 할 수 있었다. 화면과 동작은 IntelliJ IDEA 2026.3에서 확인했다. 확인하지 못한 것은 아래에 적었다.

## 설정

| 항목 | 처음 값 | 하는 일 |
|---|---|---|
| **Show auto-import tooltip for: Classes** | 켬 | 모르는 클래스 이름 위에 import 안내를 띄운다. |
| **Static methods and fields** | 켬 | 정적 메서드와 필드에도 같은 안내를 띄운다. |
| **Insert imports on paste** | Always | 붙여넣은 Java 코드에 필요한 import를 넣는다. |
| **Add unambiguous imports on the fly** | 끔 | 후보가 하나뿐인 클래스를 편집하는 동안 import한다. |
| **Optimize imports on the fly** | 끔 | 필요 없어진 import를 편집하는 동안 지운다. |
| **Include auto-import of static members in completion** | 비어 있음 | import 없이 완성에 나올 클래스나 멤버. 앞에 `-`를 붙이면 뺀다. |
| **Exclude from auto-import and completion** | 비어 있음 | 안내, 자동 import, 완성에서 뺄 클래스, 패키지, 멤버. |

## 정적 메서드와 필드의 안내

- `emptyList()`처럼 import가 필요한 이름 위에 `Import static method…`가, 상수에는 `Import static constant…`가 나온다. `Alt+Enter`로 import한다.
- 프로젝트와 라이브러리와 JDK에서 찾는다. 메서드는 인자가 맞는 것만 나온다.
- 후보가 여럿이면 목록에서 고른다.

## 빼기

- **Class to Import** 목록에서 `→`를 누르거나 줄 끝의 화살표를 누르면 `Exclude 'java.awt.List' from auto-import`와 그 위 패키지가 나온다. 고르면 **Auto Import** 화면이 열리고 새 줄이 추가되어 있다. **OK**나 **Apply**를 눌러야 저장된다.
- 패키지를 빼면 그 아래 패키지도 함께 빠진다. `*`는 아무 글이나 뜻한다(`*.internal`).
- 줄마다 **IDE**(모든 프로젝트)와 **Project**(이 프로젝트) 중 하나를 고른다. 둘을 합쳐서 쓴다.
- Java 엔진을 다시 시작하지 않아도 바로 적용된다.

## 붙여넣기

- Rocketbrain의 Java 편집기에서 복사하거나 잘라 낸 코드를 다른 Java 파일에 붙여넣으면, 그 코드가 쓰던 클래스와 정적 멤버의 import가 함께 들어간다. 이름만 보고 짐작하지 않고 원래 파일에서 가리키던 것을 넣는다.
- 붙여넣은 곳에서 같은 이름이 다른 클래스를 뜻하면 `java.util.List`처럼 전체 이름으로 바꾼다.
- `Ctrl+Z` 한 번으로 붙여넣은 글과 import를 함께 되돌린다.
- **Ask**는 넣을 이름을 상자 목록으로 먼저 묻는다. **Never**는 넣지 않는다.

## 편집하는 동안

- 열기만 한 파일은 바꾸지 않는다. 한 글자라도 고치면 그 파일 전체를 본다.
- **Add unambiguous imports on the fly**는 커서가 닿아 있는 이름을 건너뛰고, 커서가 떠나면 import한다. 정적 멤버는 대상이 아니다.
- **Optimize imports on the fly**는 파일에 오류가 있으면 기다린다. 순서만 틀린 import는 그대로 두고, 지울 것이 있을 때 순서도 함께 맞춘다.
- `Ctrl+Z` 한 번으로 바로 앞의 입력과 함께 되돌린다. 되돌린 뒤에는 다시 고칠 때까지 넣지 않는다.

## 달라진 것

- 정적 멤버 목록의 기본값이 원본처럼 비었다. 전에는 `java.lang.Math.*`, `java.util.Collections.*`, JUnit과 TestNG의 `Assert.*` 등 일곱 항목이 있어 이 멤버들이 첫 완성에 나왔다. 필요하면 목록에 직접 넣는다. 이름 위의 안내는 목록이 비어 있어도 모든 클래스에서 찾는다.
- 목록에는 200개까지 넣을 수 있다. 전에는 32개였다.
- `List<String> names = new `처럼 `new` 뒤에 아무것도 치지 않고 `Ctrl+Shift+Space`를 누르면 `ArrayList`와 `LinkedList`가 목록 앞에 나온다. 지금까지는 JDK의 구현 클래스가 빠져 있었다. `Set`, `Map`, `Queue`, `Deque` 등 표준 컬렉션도 같다. 그 자리에서 컴파일되는 것만 보인다.

## 원본과 다르거나 확인하지 못한 것

- 원본에서 붙여넣기를 관찰하지 못했다. 관찰하려면 사용자의 클립보드를 써야 했기 때문이다. **Ask** 창의 모양과 전체 이름으로 바꾸는 규칙은 Rocketbrain이 정한 것이다.
- Rocketbrain 밖에서 복사한 글과 다른 창에서 복사한 글에는 import를 넣지 않는다. 이때는 이름 위의 안내를 쓴다.
- **Optimize imports on the fly**는 원본에서 프로젝트마다 따로 저장하는 설정이다. 여기서는 모든 프로젝트에 함께 적용된다.
- `Exclude …`를 고르면 원본은 **Auto Import** 화면만 든 창을 연다. 여기서는 설정 창 전체를 그 화면으로 연다.
- 제외 목록의 둘째 칸에서 원본은 `IDE`만 확인했다. 다른 값의 이름과 후보가 여럿인 정적 멤버 목록의 제목도 확인하지 못했다.
- `com.sun`, `sun`, `jdk` 같은 JDK 내부 패키지는 목록과 관계없이 늘 뺀다.
- 파일이 1MB를 넘으면 붙여넣기와 편집하는 동안의 import를 하지 않는다.
- Kotlin, Groovy, XML, JSP 부분은 이 버전에서 바뀌지 않았다.

## 설치본 확인

이 버전은 0.562.0과 함께 묶어 공개한다. [Windows x64 빌드 52878697455](https://github.com/Fenrindale/Rocketbrain/actions/runs/52878697455)의 격리 설치본에서 **31건**을 확인했다. 모르는 이름의 정적 메서드·필드·클래스를 `Alt+Enter`로 넣는 것, 목록에서 빼기와 설정에 저장, 정적 멤버의 완성, 붙여넣은 코드가 가져오는 import와 한 번의 Undo, 편집하는 동안 넣고 지우는 것을 검사했다. 붙여넣기는 시스템 클립보드를 쓰지 않고 편집기에 붙여넣기 이벤트를 보내 확인했다.

설정을 적용하면 Java 서버가 한 번 다시 시작되어 몇 초 동안 완성 목록이 비어 있을 수 있다. 시험도 한 번 여기에 걸려 다시 돌렸다.
