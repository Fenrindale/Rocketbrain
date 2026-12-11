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

## 설치본 결과

첫 빌드(48776345717, 커밋 92a747f6)는 소스 패치 목록에 `editor.ts`가 없어 소스 기여 증명 시험에서 멈췄다. 목록에 넣은 커밋 1e0c28e6을 다시 빌드(48777042011)했고, 그 설치본을 새 상태로 띄워 DataGrip 모드로 바꿨다. setup SHA-256은 `4ab9a2c97eae55a059f898774996322120e9e74e6cdf7e9e5e6a46212397e4a0`이다. 창은 1400×850이다.

| 확인 | 결과 |
| --- | --- |
| Files에서 Ctrl+Shift+' | Files 501,42 895×776, 편집기 26px 폭. Database Explorer 463px은 그대로다. 다시 누르면 Files 342px, 편집기 579px로 돌아온다 |
| Database Output 기록에서 Ctrl+Shift+' | 위쪽 부분이 모두 30px 높이, Database Output 4,76 1392×742. 다시 누르면 위쪽 480px, Database Output 292px로 돌아온다 |
| Database Explorer에서 Ctrl+Shift+' | Database Explorer 4,42 1016×480, 편집기 26px 폭. Files와 Database Output은 그대로다. 다시 누르면 돌아온다 |

측정한 편집기 상자는 26px이고, 원본 DataGrip은 Files 890px, 편집기 30px, Database Explorer 1000px이었다.
