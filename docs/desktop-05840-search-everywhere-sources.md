# 0.584.0 Search Everywhere가 찾는 것

두 번 Shift로 여는 창이 계산 값, 실행 구성, Git, 전에 연 파일도 찾는다. `Settings > Advanced Settings > Search Everywhere`의 줄도 실제로 동작한다. 이름, 순서, 처음 값은 IntelliJ IDEA와 DataGrip 2026.3을 따른다.

## All 탭에 더해진 것

| 찾는 것 | 예 | Enter |
| --- | --- | --- |
| 계산 값 | `12*3`은 `Result: 36`, `sqrt(16)+1/3`은 `Result: 4.333333333` | 값을 복사한다 |
| 전에 연 파일 | `Shelf.java`를 열었다면 `shel`에서 맨 위에 온다 | 파일을 연다 |
| 실행 구성 (Java) | `Shelf Server` | 디버그한다. Shift+Enter는 실행한다 |
| 엔드포인트 (Java) | `books/{id}`, `/books/{id}` | 그 메서드로 간다 |
| Git | 브랜치, 태그, 커밋 메시지의 단어, 7자 이상의 해시 | Git 창의 Log를 그 커밋에서 연다 |

- 순서는 계산 값, 전에 연 파일, 파일과 기호, 동작 세 줄, 실행 구성, 나머지 동작, Git, 텍스트다.
- **Filter**에서 찾을 것을 고른다. 끈 것은 묻지도 않는다.
- 빈 입력란에는 전에 연 파일이 나온다. 지금 편집기에 있는 파일은 뺀다.
- 저장소가 여럿이면 여덟 개까지 찾고, Enter는 그 저장소의 Log를 연다.

## 프로젝트 밖

- 프로젝트에서 아무것도 찾지 못하면 라이브러리와 JDK에서 이어 찾는다. 거기서 찾으면 **Include non-project items**가 저절로 켜진다. 다른 말을 치면 다시 프로젝트부터 찾는다.
- 어디에도 없으면 `Nothing found.` 아래에 **Set scope to all places**가 나온다.
- 상자나 범위를 직접 고르면 창을 닫을 때까지 그대로 둔다.
- 프로젝트 밖의 줄은 바탕색이 다르고, 오른쪽에 라이브러리 이름이 나온다. JDK의 클래스는 `< JDK >`로 적는다.

## 설정

모두 `Settings > Advanced Settings`에 있다.

| 줄 | 하는 일 |
| --- | --- |
| Wait for all contributors to finish before showing results | 다 찾은 뒤에 보인다. 끄면 찾는 대로 보인다 |
| Contributors waiting timeout (ms) | 이 시간이 지나면 그때까지 찾은 것을 보인다 |
| Show notifications above search results | Java 파일을 아직 읽는 중이면 목록 위에 적는다 |
| Show recent files at the top of results list | 전에 연 파일을 맨 위에 둔다 |
| Show text search results in Search Everywhere | 끄면 Text 탭과 All의 텍스트 줄이 없어진다 |
| Enable typo-tolerant search in the Search Everywhere Action tab | `cmomit`으로도 Commit을 찾는다. 네 자부터 한 글자, 여덟 자부터 두 글자까지 봐준다 |
| Version Control. Git: Show Git tab in Search Everywhere | Actions와 Text 사이에 Git 탭을 둔다. 처음에는 꺼져 있다 |
| User Interface: Disable double modifier key shortcuts | 두 번 Shift와 두 번 Ctrl이 아무 일도 하지 않는다 |

## 원본과 다른 것

- All의 순서는 정해져 있다. 원본은 찾은 때와 무게에 따라 바뀐다.
- `Top Hit`는 따로 고를 수 없다. `/`로 시작하는 설정과 Keymap의 약어는 늘 찾는다.

## 아직 되지 않는 것

보이지만 꺼져 있다.

- Filter의 `Config keys`와 `Non-indexable files`
- 기계 학습으로 정렬하는 세 줄

## 확인하지 못한 것

- 원본에서 계산 값, 커밋, 태그 줄의 Enter. 계산 값은 복사하는 것으로 보고 만들었다
- 원본의 계산기가 받는 함수 전체와 각도의 단위. `sin`, `cos`, `tan`은 도로 계산한다
- 목록 위에 나오는 알림의 원본 글과, 기다리기를 껐을 때 원본의 움직임

## 설치본 확인

이 버전은 0.587.0과 함께 묶어 공개한다. [Windows x64 빌드 53159234061](https://github.com/Fenrindale/Rocketbrain/actions/runs/53159234061)의 격리 설치본, 실제 Java 엔진과 이 컴퓨터의 Git에서 **21건**을 확인했다. 계산 값, 실행 구성, 엔드포인트, 브랜치와 커밋, 전에 연 파일, 프로젝트에 없는 이름을 라이브러리에서 찾기, Git 탭과 고급 설정의 줄을 검사했다. 계산 값에서 Enter는 클립보드에 쓰므로 누르지 않았다.
