# 0.562.0 그려진 문서 주석과 Reader Mode

Java 파일의 문서 주석(`/** … */`)을 IntelliJ IDEA 2026.3처럼 글 대신 읽기 좋은 모양으로 보여 준다. 라이브러리 소스와 쓸 수 없는 파일은 Reader Mode로 열린다. 파일의 내용은 바뀌지 않는다.

## 문서 주석

- `Ctrl+Alt+Q`(`Toggle Rendered View`)는 커서가 있는 선언의 주석을 그리거나 글로 되돌린다. 선언에 주석이 없으면 그 선언을 담은 바깥 선언의 주석이 바뀐다.
- 주석 옆에 마우스를 두면 거터에 단추가 나온다. 누르면 같은 일을 한다.
- 그려진 주석에는 강조, 목록, 코드, 링크, 그리고 `Params`, `Returns`, `Throws`, `Since`, `See Also` 같은 표가 보인다. 폭은 680px까지이고 편집기가 좁으면 줄이 먼저 바뀐다.
- 링크를 누르면 그 자리에 설명 창이 뜬다. 창 안의 링크로 계속 갈 수 있다.
- 오른쪽 단추 메뉴에는 `Toggle Rendered View`, `Render All Doc Comments`, `Adjust Appearance…`가 있다. `Adjust Appearance…`에서 글자 크기와 최대 폭을 고르고 `Reset`으로 되돌린다.
- `Render All Doc Comments`는 `Settings > Editor > General > Appearance > Render documentation comments`와 같은 값이다. 켜면 여는 파일의 주석이 모두 그려진다.
- 찾기나 오류 이동으로 커서가 그려진 주석 안에 들어가면 그 주석은 글로 펼쳐진다. 새로 쓴 주석은 글로 남는다. 다른 파일에 갔다 돌아와도 주석마다 고른 상태가 남는다.

## Reader Mode

- 라이브러리 소스와 읽기 전용 파일의 오른쪽 위, 문제 수 왼쪽에 `Reader Mode` 단추가 있다. 누르면 꺼지고 책 모양 단추가 된다. 모든 파일에 함께 적용된다.
- `Settings > Editor > Reader Mode`에서 문서 주석, 오류와 경고 표시, 글꼴 합자, 넓은 줄 간격, 코드 비전 힌트를 고른다. 처음에는 문서 주석만 켜져 있다.
- 읽기 전용 속성이 있는 파일은 이제 읽기 전용으로 열린다. 글을 치면 쓸 수 있게 바꾸는 링크가 나온다. 0.561.0까지는 그런 파일도 바로 고칠 수 있었고, 저장할 때 물었다.

## 원본과 다르거나 확인하지 못한 것

- `Format code according to preferred style`은 고를 수 없다. 원본은 읽기 전용 파일의 배치를 활성 양식대로 보여 준다.
- Kotlin 주석은 그리지 않는다.
- 그려진 글은 마우스로 선택하거나 복사할 수 없다. 글로 되돌리면 된다.
- 그려진 주석을 누르면 커서는 그 선언의 줄에 선다. 원본은 주석이 시작하는 곳에 선다.
- 주석의 앞이나 뒤에 다른 코드가 같은 줄에 있으면 그리지 않는다.
- 글자 크기는 Quick Documentation의 `Adjust Font Size…`와 같은 값이다. 원본도 같은 값을 쓰는지는 확인하지 못했다.
- 원본에서 읽기 전용 Java 파일의 주석이 그려지지 않은 적이 있었다. 이유를 알 수 없어 Rocketbrain은 설정대로 그린다.
