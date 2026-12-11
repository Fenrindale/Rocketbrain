# Desktop 0.213.0 위 도구 창을 숨겨도 아래 칸은 남기

0.213.0에서는 나뉜 두 도구 창이 원본처럼 따로 열리고 닫힌다. Structure 칸 제목도 원본처럼 `Structure`로 보인다. 위 도구 창(Project, Database Explorer, Files)을 숨기면 아래 칸(Bookmarks, Structure)이 그 쪽을 혼자 다 쓴다. 위 도구 창을 다시 열면 다시 반씩 나뉜다. IntelliJ IDEA 모드에서 Bookmarks와 Structure는 같은 왼쪽 아래 자리라서 하나를 열면 다른 하나가 닫힌다.

## 원본 기록

2026-12-12 IntelliJ IDEA 2026.3에서 Project 아래에 Structure를 연 뒤 도구 창 영역을 읽었다.

| 순서 | 결과 |
| --- | --- |
| Alt+7 | Project 46,40 456×457, Structure 46,497 456×457 |
| 왼쪽 막대 Project 단추 | Project가 숨고 Structure가 46,40 456×914로 왼쪽을 다 쓴다 |
| Project 단추 다시 | Project 46,40 456×458, Structure 46,498 456×456으로 다시 나뉜다 |
| Structure 단추 | Structure가 숨고 Project가 46,40 456×914가 된다 |

화면은 `orig-idea/project-hidden-0213.png`에 남겼다. 관찰 뒤 원본은 Project만 연 처음 상태와 편집기 초점으로 되돌렸다.

IntelliJ IDEA에서 왼쪽 아래 자리는 도구 창 하나만 보인다. Bookmarks와 Structure가 모두 왼쪽 아래라서 하나를 열면 다른 하나가 닫힌다.

## 0.212.0까지

위 도구 창을 숨기는 모든 길(막대 단추 두 번째 누르기, 단추 우클릭 Hide, Shift+Esc)이 그 쪽 영역 전체를 닫았다. 그래서 아래 칸도 함께 사라졌다. Project 아래에 Bookmarks와 Structure를 둘 다 열면 세 칸이 되었다.

## 바꾼 것

| 부분 | 0.212.0 | 0.213.0 |
| --- | --- | --- |
| 위 도구 창 숨기기 | 그 쪽 영역 전체를 닫음 | 아래 칸만 남기고 그 칸이 그 쪽을 다 쓴다. Bookmarks는 자기 묶음으로, Structure는 Code OSS가 그 쪽에 새로 만드는 묶음으로 옮긴다 |
| 위 도구 창 다시 열기 | 위 도구 창만 열림 | 그 쪽에 혼자 열려 있던 아래 칸을 다시 아래 절반으로 들인다. Alt+1도 같다 |
| 혼자 남은 Structure를 다시 누르기 | 해당 없음 | 그 쪽 영역을 닫는다. 다시 누르면 혼자 열린다. 위 도구 창이 닫혀 있는 동안에는 위 도구 창을 함께 열지 않는다 |
| Project 아래 Bookmarks와 Structure | 둘 다 열려 세 칸 | 나중에 연 것만 남는다 |
| Structure 제목 | Code OSS 이름 `Outline` | 칸 머리글과 혼자 열린 Structure의 머리글 모두 `Structure` |

## 시험

`test/desktop-workbench-split-top.test.js`

- Bookmarks가 Project 아래에 있을 때 Project 단추를 누르면 왼쪽 영역은 열린 채 Bookmarks가 자기 묶음으로 옮겨 혼자 보인다. Project 단추는 눌리지 않은 상태가 된다. 다시 누르면 Bookmarks가 Project 묶음으로 돌아온다.
- Structure가 Project 아래에 있을 때 Project에 초점을 두고 Shift+Esc를 누르면 Structure가 왼쪽 새 묶음으로 옮겨 혼자 보인다. Structure 단추는 왼쪽 영역을 닫고, 다시 누르면 옮기지 않고 혼자 연다.
- Bookmarks를 연 뒤 Alt+7을 누르면 Bookmarks가 닫혀 자기 묶음으로 돌아가고 Structure가 Project 아래에 들어간다.
- DataGrip 모드에서 Files 아래 Structure가 있을 때 Files 단추를 누르면 Structure가 오른쪽 새 묶음에 혼자 보이고, 다시 누르면 Files 아래로 돌아온다.
- Project 단추 우클릭 Hide도 Bookmarks를 남긴다.
- Bookmarks만 혼자 남은 뒤 Alt+1을 누르면 Bookmarks가 Project 아래로 돌아온다.

`test/desktop-workbench-bookmarks-tool.test.js`의 DataGrip Structure 시험은 칸 제목 `Outline`에서 시작해 `Structure` 머리글을 찾는다. 이름을 바꾸는 줄을 빼면 이 시험이 실패한다.

`hideSplitTop`이 늘 아무것도 하지 않게 바꾸면 이 파일의 시험 6개 중 5개가 실패하고, 다시 들이는 줄 두 곳을 빼면 3개가 실패한다.

## 남은 차이

- 혼자 남은 Structure의 머리글은 Code OSS 묶음 머리글이다. 단추는 Code OSS 단추이고, 설치본에서 제목이 `Outline`으로 보였다(Code OSS가 제목을 나중에 다시 쓴다). 제목은 0.214.0에서 고쳤다([desktop-02140-structure-view-options.md](desktop-02140-structure-view-options.md)).
- 다시 나눌 때 Rocketbrain은 늘 반씩 나눈다. 원본이 이전 비율을 기억하는지는 보지 않았다.

## 설치본 결과

빌드 48879525602(커밋 d4a64d3b)의 설치본을 1400×850 새 상태로 띄우고 `md-probe.md`를 열었다. setup SHA-256은 `1de29c448e2b4245fcfc0ba2dca5e403b47e149b6390d03825450a21191270be`이다. 막대 단추는 마우스로 눌렀다.

IntelliJ IDEA 모드(왼쪽):

| 순서 | 결과 | 눌린 단추 |
| --- | --- | --- |
| Alt+7 | Project 49,75 437×368, Structure 49,443 437×369. 칸 제목 `Structure` | Project, Structure |
| Project 단추 | Structure 혼자 49,75 437×737. 위 제목 `Outline` | Structure |
| Project 단추 다시 | Project 368, Structure 369로 다시 나뉜다 | Project, Structure |
| Alt+2 | Structure가 닫히고 Project 368, Bookmarks 369 | Project |
| Project 단추 | Bookmarks 혼자 437×737, 위 제목 `Bookmarks` | 없음 |
| Alt+1 | Project 368, Bookmarks 369로 다시 나뉜다 | Project |

DataGrip 모드(오른쪽, `database-mode` 뒤 첫 실행 화면을 한 번 더 닫았다):

| 순서 | 결과 | 눌린 단추 |
| --- | --- | --- |
| Alt+7 | Files 1055,75 339×368, Structure 1055,443 339×369 | Database Explorer, Files |
| Files 단추 | Structure 혼자 1055,75 339×737. 위 제목 `Outline` | Database Explorer |
| Files 단추 다시 | Files 368, Structure 369로 다시 나뉜다 | Database Explorer, Files |

화면은 `s56-java/shots/structure-alone-0213.png`, `structure-alone-dg-0213.png`에 남겼다.

설치본에서 찾은 차이: 혼자 남은 Structure의 위 제목이 `Outline`이다. 0.214.0에서 고친다.
