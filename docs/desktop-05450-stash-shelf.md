# 0.545.0 Stash와 Shelf에서 되돌리고 지우기

Commit 도구 창의 **Stash** 탭과 **Shelf** 탭에서 꺼져 있던 메뉴가 IntelliJ IDEA 2026.3처럼 움직인다. 두 모드(Java, Database)에서 같다.

## Stash 탭

- **Unstash…**: 창에서 되돌리는 방법을 고른다.
  - **Pop stash**를 켜면 되돌린 뒤 목록에서 뺀다. 단추가 **Pop Stash**로 바뀐다.
  - **Reinstate index**를 켜면 스테이징했던 것까지 되돌린다.
  - **As new branch**에 이름을 쓰면 stash를 만든 커밋에서 새 가지를 시작해 그 위에 되돌리고, Git이 stash를 목록에서 뺀다. 두 상자는 꺼지고 단추는 **Branch**가 된다. 이미 있는 이름이면 단추가 꺼진다.
- **Drop**(Delete 키): 물어본 뒤 그 stash를 지운다. 다음 stash가 골라진다.
- **Clear**: 한 번 물어본 뒤 모두 지운다. 화면을 연 뒤 목록이 바뀌었으면 지우지 않고 알린다.
- 여러 stash를 함께 고를 수 있다. 원본처럼 이때는 Apply, Pop, Unstash…, Drop이 꺼지고 Delete 키는 아무 일도 하지 않는다.
- 스테이징한 것이 있던 stash에는 파일 아래에 접힌 **Index on <가지>** 묶음이 있다. 여기서 Show Diff를 하면 스테이징했던 내용을 비교한다.
- 되돌리기가 끝나면 알림이 나온다.

## Shelf 탭

- **Rename…**(F2): 행 안에서 이름을 고친다. Enter로 끝내고 Escape로 그만둔다.
- **Delete…**(Delete 키): 묻지 않고 **Recently Deleted**로 보낸다. 알림의 **Undo**를 누르면 날짜까지 그대로 돌아온다.
  - 여러 shelf를 한꺼번에 지울 수 있다.
  - 파일만 골라 지우면 그 파일은 같은 이름의 다른 shelf에 담겨 Recently Deleted로 간다. Undo를 누르면 원래 shelf의 제자리로 돌아온다.
- **Recently Deleted**는 접혀 있고 옆에 파일 수가 나온다. 여기서 다시 Delete를 하면 **묻지 않고 영구히 지운다**. 원본과 같다.
- **Restore**: Recently Deleted에서만 켜진다. 되돌린 shelf는 지금 시각으로 맨 위에 온다.
- **View Options ▸ Already Unshelved**: 되돌리면서 shelf에서 뺀 파일을 굵은 회색 이름으로 보여 준다. 다시 되돌릴 수도 있다.

## 고친 것

- **Remove successfully applied files from the shelf**를 켜고 모두 되돌린 shelf는 전에 Recently Deleted로 갔다. 이제 원본처럼 Already Unshelved가 된다. 전에 그렇게 옮겨진 shelf도 이제 Already Unshelved를 켜야 보인다.
- 그 상자를 켜고 일부 파일만 되돌리면 전에는 그 파일이 shelf에서 사라졌다. 이제 같은 이름의 되돌린 shelf로 남는다.
- Shelf 탭의 **Group By ▸ Directory**와 **Module**은 0.380.0부터 골라도 적용되지 않았다. 이제 적용되고 다음에도 남는다.

## 우리가 정한 것

- 원본은 Recently Deleted를 펼친 채 shelf를 지웠을 때 무엇이 골라지는지 확인하지 못했다. Rocketbrain은 남은 다음 shelf를 고른다. Delete를 연달아 눌러도 방금 지운 것이 영구히 지워지지 않게 하려는 것이다.
- 이름을 고치다가 다른 곳을 누르면 쓴 이름이 남는다. 빈 이름은 받지 않고 전 이름을 둔다.
- Apply와 Pop 단추로 되돌려도 Unstash… 창과 같은 알림을 낸다. 원본에서는 창으로 되돌린 때의 알림만 확인했다.
- 질문과 알림의 글은 Rocketbrain의 문장이다.

## 남은 차이

- 여러 shelf를 골라 Unshelve…를 누르면 첫 shelf만 되돌린다. 원본에서는 확인하지 못했다.
- Stash 탭의 Group By는 아직 꺼져 있다.
- 되돌리다 충돌하면 Git의 말을 알림으로 보여 준다. 원본의 충돌 해결 흐름은 확인하지 못했다.
- 원본은 shelf를 프로젝트의 `.idea/shelf`에 두고, Rocketbrain은 Git 폴더 안에 둔다. 서로의 shelf는 보이지 않는다.

## 설치본 확인

이 버전은 0.547.0과 함께 묶어 공개한다. [Windows x64 빌드 52752261277](https://github.com/Fenrindale/Rocketbrain/actions/runs/52752261277)의 격리 설치본에서 **36건**을 확인했다. **Unstash…** 창과 새 브랜치, **Drop**과 **Clear**의 질문, shelf의 이름 바꾸기·지우기·**Undo**·**Restore**, 파일 하나만 지우고 되살리기, **Already Unshelved**와 **Group By**를 검사했다.
