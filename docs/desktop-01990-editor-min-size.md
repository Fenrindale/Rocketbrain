# Desktop 0.199.0 편집기 최소 크기

0.199.0에서는 도구 창을 최대화하거나 경계를 끌 때 편집기가 가로세로 30px까지 줄어든다. 원본 IntelliJ IDEA와 DataGrip이 이렇다.

## 원본 기록

- IntelliJ IDEA 2026.3: Problems 도구 창에서 Ctrl+Shift+'를 누르면 위쪽의 Project와 편집기가 30px 높이로 줄고 Problems가 46,70 1308×884가 된다.
- DataGrip 2026.3: Files 도구 창에서 Maximize를 고르면 편집기가 30px 폭으로 줄고 Files가 498,40 890×590이 된다. Database Explorer와 Database Output은 그대로다.

## 0.198.0까지의 동작

Code OSS는 모든 편집기 그룹을 가로 220px, 세로 70px보다 작게 만들지 않는다. 그래서 0.194.0 설치본에서 Database Output을 최대화하면 위쪽 부분이 70px에서 멈췄고, 0.196.0 설치본에서 Files나 Database Explorer를 최대화하면 편집기가 216px 폭으로 남았다.

## 바꾼 것

| 부분 | 0.198.0 | 0.199.0 |
| --- | --- | --- |
| 편집기 그룹 최소 크기 | 220×70px | 30×30px |
| 아래 도구 창 최대화 (Ctrl+Shift+') | 위쪽 부분이 70px 높이로 남는다 | 30px 높이로 남는다 |
| 옆 도구 창 최대화 | 편집기가 216px 폭으로 남는다 | 30px 근처까지 줄어든다 |
| 경계 끌기 | 편집기가 220×70px에서 멈춘다 | 30×30px에서 멈춘다 |

소스 빌드가 고정된 Code OSS의 `src/vs/workbench/browser/parts/editor/editor.ts`에서 `DEFAULT_EDITOR_MIN_DIMENSIONS`를 `new Dimension(30, 30)`으로 바꾼다. 파일의 SHA-256이 고정값과 다르면 빌드가 멈춘다. 편집기 그룹의 탭 줄과 편집기 영역은 Code OSS가 남은 높이 안에서 나눈다. 30px에서는 탭 줄이 잘린다. 원본도 30px에서 탭 줄의 일부만 보인다.

## 시험

- `test/editor-min-size.test.js`: 고정된 줄만 `new Dimension(30, 30)`으로 바뀐다. 줄이 없거나 두 번 있거나 파일 해시가 다르면 거부한다. 소스 빌드 패처가 해시를 확인한 뒤 이 패치를 쓴다.
