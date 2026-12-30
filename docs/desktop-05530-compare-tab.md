# 0.553.0 비교 탭의 도구 줄

두 글을 비교하는 탭에 IntelliJ IDEA 2026.3과 같은 도구 줄을 넣었다. 파일 비교, Git 비교, 클립보드 비교, 데이터베이스 정의 비교처럼 비교 탭으로 열리는 것에 모두 나온다. Code OSS가 탭 줄에 두던 비교 단추는 없앴다.

## 도구 줄

- 왼쪽부터 **Previous Difference**(`Shift+F7`), **Next Difference**(`F7`), **Jump to Source**(`F4`), **Collapse Unchanged Fragments**, **Swap Sides**가 있다.
- 오른쪽에는 `5 differences`처럼 차이의 수, **Side-by-side viewer**와 **Unified viewer**, **Settings**(`Ctrl+Shift+D`)가 있다.
- 이전·다음 단추는 캐럿이 있는 쪽을 기준으로 움직인다. 앞이나 뒤에 차이가 없으면 꺼지고, `F7`도 처음으로 돌아가지 않는다.
- **Jump to Source**는 캐럿이 있는 쪽의 파일을 같은 줄에서 연다. Git의 옛 내용이면 지금 파일을 연다.
- **Swap Sides**는 두 파일을 비교할 때만 보인다. 좌우와 탭 이름이 함께 바뀐다.
- 여러 파일에서 연 Git 비교에는 **Compare Previous File**(`Alt+Shift+Left`), `1/3 files`, **Compare Next File**(`Alt+Shift+Right`)이 함께 나온다.

## 양쪽 이름

- 파일은 프로젝트 안의 경로로 보인다. 마우스를 올리면 전체 경로가 나온다.
- Git 비교는 왼쪽에 자물쇠와 커밋, 오른쪽에 `Local`이 보인다.
- 줄 구분자가 다르면 이름 줄의 오른쪽 끝에 `LF`와 `CRLF`가 나온다.
- 내용이 같으면 `Contents are identical`, 줄 구분자만 다르면 `Contents have differences only in line separators` 띠가 나온다. **Hide**로 숨긴다.
- **Unified viewer**에서는 이름 두 줄이 위아래로 선다.

## Settings 메뉴

- **Show Diff in Separate Window** 비교 탭을 별도 창으로 옮긴다. 도구와 이름은 주 창과 같다. 0.325.0부터는 비교 탭이나 편집기를 별도 창으로 옮기면 오류가 나고 내용이 보이지 않았다. 이제 열린다.
- **Ignore Differences** None, Trim whitespaces, Ignore whitespaces, Ignore whitespaces and empty lines, Ignore imports and formatting.
- **Highlighting Differences** Lines, Words, Split changes, Characters, None. None은 두 칸으로 볼 때만 있다.
- **Appearance** 공백, 줄 번호, 들여쓰기 안내선, 줄 바꿈.
- 고른 것은 모든 비교 탭에 바로 적용되고 다음에도 남는다. Code OSS에 같은 설정(`diffEditor.*`)이 있으면 그것을 쓰고, 나머지는 `rocketbrain.desktop.comparison`에 둔다.

## 처음 상태가 바뀐 것

- 줄 앞뒤 공백의 차이도 센다(**None**). 전에는 무시했다.
- 탭이 좁아도 두 칸으로 보인다. 전에는 한 칸으로 바뀌었다.
- 접었을 때 바뀐 줄 위아래로 4줄이 남는다. 전에는 3줄이었다.
- 두 파일을 비교한 탭의 이름은 `Left.java - Right.java`다.

직접 정한 `diffEditor.*` 설정이 있으면 그대로 쓴다.

## Find 창의 안내

0.548.0의 [Find Usages](desktop-05480-object-usages.md)는 연결되지 않은 데이터 소스의 정의를 찾지 않는다. 0.552.0에서는 콘솔이나 파일에 결과가 있으면 이 사실이 화면에 나오지 않았다. 이제 Find 창 아래에 10초 동안 안내가 나온다. 읽지 못한 정의나 끝나지 않은 문자열이 있는 SQL 파일도 같은 자리에서 알린다.

## 원본과 다르거나 확인하지 못한 것

- 오른쪽 내용을 왼쪽으로 옮기는 화살표(`<<`)가 줄 옆에 없다. 왼쪽이 고칠 수 있는 파일이면 `Ctrl+Alt+A`로 옮긴다.
- **Align Changes In Side-by-Side Diff**와 **Synchronize Scrolling**은 늘 켜져 있고 끌 수 없다. 원본은 Align Changes가 처음에 꺼져 있다.
- `HEAD`와의 비교는 커밋 해시 대신 `HEAD`라고 쓴다.
- **Swap Sides**를 누르면 원본은 탭 이름이 `Diff`로 바뀐다. 여기서는 두 이름의 순서를 바꾼다.
- **Breadcrumbs**와 **Help**는 꺼져 있다.
- 빈 줄이나 import를 무시해서 접힐 부분의 길이가 양쪽에서 다르면 접지 않는다.
- 다음은 원본에서 확인하지 못했다.
  - 여러 파일을 비교할 때 마지막 차이에서 `F7`을 더 누르면 하는 일. 여기서는 멈춘다.
  - 설정을 바꿨을 때 이미 열린 다른 비교 탭에 바로 적용되는지.
  - 별도 창의 모양과 Appearance의 결과.
- DataGrip의 비교 탭은 따로 대조하지 않았다. IDEA에서 본 화면을 두 모드에 쓴다.

## 설치본 확인

이 버전은 0.557.0과 함께 묶어 공개한다. [Windows x64 빌드 52845628735](https://github.com/Fenrindale/Rocketbrain/actions/runs/52845628735)의 격리 설치본에서 IntelliJ IDEA 모드 35건, DataGrip 모드 6건, 모두 **41건**을 확인했다. 차이의 수, 앞뒤 차이로 가는 키와 양 끝에서 멈추는 것, 무시할 차이와 칠하는 단위, 한 줄 보기와 두 줄 보기, 접기, 좌우 바꾸기, 내용이 같을 때의 안내, 여러 파일의 비교, 별도 창에서 글과 도구가 보이는 것을 검사했다.

연결을 끊은 데이터 소스에서 정의를 찾지 않았다는 안내는 0.548.0의 시험을 일회용 MySQL 8.4.13으로 다시 돌려 확인했다(11건). 파일에 결과가 있을 때도 Find 창에 나온다.
