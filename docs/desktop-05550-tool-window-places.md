# 0.555.0 도구 창의 여섯 자리

IntelliJ IDEA 2026.3과 DataGrip 2026.3은 왼쪽, 오른쪽, 아래에 도구 창 자리를 두 개씩 둔다. 한쪽의 두 자리에 있는 창은 함께 열린다. 지금까지는 Structure와 Bookmarks만 다른 창 아래에 열렸고, 이제 모든 도구 창이 여섯 자리 가운데 하나에 선다.

## 자리

- 창의 메뉴에 있는 `Move to`와 `Window > Active Tool Window > Move to`의 여섯 행이 모두 동작한다. Left Top, Left Bottom, Bottom Left, Bottom Right, Right Bottom, Right Top이고 지금 자리는 비활성이다.
- 왼쪽과 오른쪽의 두 창은 위아래로, 아래쪽의 두 창은 좌우로 선다. 하나만 열려 있으면 그쪽 전체를 쓴다.
- 처음에는 반씩 나뉜다. 경계를 끌어 바꾼 비율은 쪽마다, IntelliJ IDEA 모드와 DataGrip 모드마다 따로 기억한다.
- 열린 창을 옮기면 열린 채로 새 자리에 서고, 그 자리에 있던 창은 닫힌다. 닫힌 창을 옮기면 닫힌 채로 자리만 바뀐다.
- 첫째 자리의 창을 닫으면 둘째 자리의 창이 그쪽 전체를 쓴다. 다시 열면 제자리로 돌아온다.
- 단추 막대의 단추를 끌면 여섯 칸이 나온다.
- 창을 잇달아 옮기거나 닫아도 마지막에 한 것이 남는다. 이 창이 조금 전에 저장한 배치가 늦게 돌아와도 지금 배치를 바꾸지 않는다. 다른 Rocketbrain 창에서 바꾼 배치는 그대로 받는다.

## 처음 자리

- IntelliJ IDEA 모드: Structure와 Bookmarks는 Left Bottom, Coverage와 Documentation은 Right Bottom.
- DataGrip 모드: Bookmarks는 Left Bottom, Structure와 Documentation, Notifications는 Right Bottom.
- 나머지는 각 쪽의 첫째 자리에 있다.

## 머리글과 단추

- 함께 열린 두 창은 저마다 이름, 탭, Options, Hide가 있는 머리글을 갖는다. Terminal의 세션 탭이나 Find의 결과 탭도 자기 창의 머리글에 있다.
- 단추 막대는 자리대로 나뉜다. 왼쪽 위와 오른쪽 위에서는 첫째 자리의 단추 다음에 구분선이 있고 그 아래가 둘째 자리다. Bottom Left는 왼쪽 막대의 아래, Bottom Right는 오른쪽 막대의 아래에 있다.
- 옮긴 단추는 위쪽 묶음에서는 맨 끝에, 아래쪽 묶음에서는 맨 위에 선다.
- 이름을 붙여 저장한 배치는 창마다의 자리와 함께 열린 창도 기억한다. 기본 배치로 되돌리면 처음 자리로 돌아간다.

## 원본과 다르거나 확인하지 못한 것

- 단추 막대를 자리대로 나누는 것은 IntelliJ IDEA 모드에만 있다. DataGrip 모드에서는 창은 옮겨지지만 단추는 있던 곳에 남는다.
- 화면이 여러 개인 창(Java Tools)은 둘째 자리에 있어도 다른 창과 함께 열리지 않고 그쪽 전체를 쓴다.
- 함께 열린 창의 머리글은 22px로, 혼자 열린 창의 머리글보다 낮다. 원본은 둘의 높이가 같다.
- 끌어 놓을 때 나오는 칸의 모양은 원본에서 확인하지 못했다.
- DataGrip의 자리는 원본의 설정 파일에서 읽은 것이고, 화면으로 대조한 것은 IntelliJ IDEA다.

## 설치본 확인

이 버전은 0.557.0과 함께 묶어 공개한다. [Windows x64 빌드 52845628735](https://github.com/Fenrindale/Rocketbrain/actions/runs/52845628735)의 격리 설치본에서 IntelliJ IDEA 모드 32건, DataGrip 모드 13건, 모두 **45건**을 확인했다. 여섯 자리로 옮기기, 같은 쪽의 두 창이 나누는 크기와 그 기억, 하나를 닫으면 남은 창이 전부 쓰는 것, 저마다의 머리글과 Hide, 단추가 서는 자리, 기본 배치로 되돌리기를 검사했다.
