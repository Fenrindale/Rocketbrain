# 0.586.0 따라 바뀌는 이름과 Git의 삭제

클래스 이름을 바꿀 때 시험, 하위 클래스, 변수 이름을 함께 바꿀 수 있다. 지운 파일은 Git 인덱스에서도 빠진다. 순서와 규칙은 IntelliJ IDEA 2026.3에서 확인한 대로다.

## 클래스와 함께 바뀌는 이름

`Rename` 창의 세 상자가 동작한다. 처음에는 셋 다 켜져 있고, 값은 프로젝트 트리와 편집기가 함께 기억한다. 편집기 안에서 바로 이름을 바꿀 때도 같은 창이 나온다.

| 상자 | 찾는 것 |
| --- | --- |
| Rename tests | 그 클래스를 시험하는 클래스 |
| Rename inheritors | 모든 단계의 하위 클래스와 구현 클래스 |
| Rename variables | 형이 그 클래스이거나, 그 클래스의 배열·컬렉션인 필드, 매개변수, 지역 변수, record의 요소 |

- `Refactor`나 `Preview`를 누르면 `Rename Tests`, `Rename Inheritors`, `Rename Variables` 창이 이 순서로 나온다. 찾은 이름이 없는 창은 나오지 않는다.
- 처음에는 아무것도 고르지 않은 상태다. **Select all**, **Unselect all**, 스페이스바로 고르고 `Rename to` 칸이나 F2로 새 이름을 고친다. 아래에는 그 이름이 있는 코드가 보인다.
- 한 창에서 `Cancel`을 누르면 그 창의 이름만 빠진다. 클래스 이름은 바뀐다.
- 새 이름은 클래스 이름의 낱말이 모두 이어져 있을 때만 제안한다. `Shelf`를 `Stand`로 바꾸면 `topShelf`는 `topStand`, `BIG_SHELF`는 `BIG_STAND`, `List<Shelf> shelfs`는 `stands`가 된다. `shelves`처럼 낱말이 달라지는 복수형은 그대로다.
- `Map`, `Optional`, 와일드카드, `var`, 하위 클래스 형의 변수는 찾지 않는다.
- 직접 쓴 getter와 setter의 이름은 그대로다. Lombok이 만드는 것은 필드를 따라간다.
- 파일 이름도 함께 바뀌고, 모두 Undo 한 번으로 돌아온다.

## 바꿀 수 없는 이름

같은 메서드나 클래스에 새 이름이 이미 있으면 그 이름은 바꾸지 않는다. 무엇이 남는지 `Names That Stay` 창에서 알리고, 나머지만 바꿀지 묻는다.

변수나 필드 하나의 이름을 바꿀 때도 같다. 그 이름을 쓰는 메서드에 같은 새 이름이 있으면 코드의 뜻이 조용히 달라지므로 바꾸지 않고 알린다.

## Git과 파일

`Settings > Version Control > Confirmation`의 두 줄이 동작한다.

- **When files are deleted**: `Ask`와 `Remove silently`는 지운 파일을 바로 인덱스에서도 뺀다. `Do not remove`는 인덱스를 그대로 둔다. 원본은 Git에서 `Ask`여도 묻지 않았고, 여기서도 묻지 않는다.
- 삭제를 Undo로 되돌리면 파일이 인덱스로도 돌아온다. 새 파일로 묻지 않는다.
- **Apply to files created outside Rocketbrain**: `When files are created`가 `Add silently`일 때만 켤 수 있다. 다른 프로그램이 만든 파일도 Git에 넣는다. Git이 무시하는 파일은 넣지 않는다.
- 다른 프로그램이 지운 파일은 인덱스에 그대로 남는다.

## 원본과 다른 것

- 창 아래의 코드는 읽기 전용이고 예약어만 색이 다르다. 원본은 편집기를 보여 준다.
- 창 오른쪽 위의 톱니 단추가 없다. 원본에서 그 메뉴를 열어 보지 못했다.
- 이름이 겹칠 때 원본의 창은 보지 못했다. `Names That Stay`는 Rocketbrain의 창이다.
- 한 창은 300줄까지, 하위 클래스는 500개까지 찾는다.
- `Highlight files changed in the last`, `Highlight directories that contain modified files`, 공백만 바뀐 줄, 서버와의 충돌 검사 줄은 아직 꺼져 있다.

## 확인하지 못한 것

- 원본에서 추가만 하고 커밋하지 않은 파일을 `Ask`나 `Remove silently`로 지울 때
- 원본의 `Remove silently`가 `Ask`와 다르게 하는 것

## 설치본 확인

이 버전은 0.587.0과 함께 묶어 공개한다. [Windows x64 빌드 53159234061](https://github.com/Fenrindale/Rocketbrain/actions/runs/53159234061)의 격리 설치본, 실제 Java 엔진과 이 컴퓨터의 Git에서 **26건**을 확인했다. Project 트리와 편집기에서 클래스를 따라 바뀌는 시험·하위 클래스·변수 이름, 지운 파일이 인덱스에서 빠지고 Undo로 돌아오는 것, 다른 프로그램이 만든 파일을 검사했다.
