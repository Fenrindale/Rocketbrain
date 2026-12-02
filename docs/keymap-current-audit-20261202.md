# Windows 키맵 현재 설치본 재점검 (2026-12-02)

기준은 IntelliJ IDEA와 DataGrip 2026.3의 공식 [Windows 기본 키맵](https://www.jetbrains.com/help/idea/reference-keymap-win-default.html?keymap=primary_default_for_windows), [DataGrip 기본 키맵](https://www.jetbrains.com/help/datagrip/reference-keymap-win-default.html?keymap=primary_default_for_windows)에서 기존에 선정한 입력·동작 400쌍이다. IntelliJ IDEA 206쌍, DataGrip 194쌍이다. [행별 원장](keymap-current-audit-20261202.json)은 400쌍과 별도 보충 입력 33개를 구분한다.

| 확인 범위 | 수 | 뜻 |
| --- | ---: | --- |
| 기존 기록의 `linked`와 과거 Windows 증거 파일 | 400/400 | 이전 버전에서 정한 입력·동작 쌍의 누적 기록. 증거 파일 17종은 현재 저장소에 있다. |
| 0.28.1 설치본에서 **해당 400쌍을 다시 누르고** 열린 화면·결과까지 확인 | **0/400** | 이번 조사는 현재 소스와 기존 근거를 전수 읽었다. 400개 키를 실제 설치본에서 재입력하지 않았다. |
| 0.28.1 설치본에서 확인된 보충 입력 | **1/33** | 공식 400쌍 밖의 `S02` Java Ctrl+클릭만 [별도 설치본 검증](java-ctrl-click-0281-installed-verification-20261202.md)이 있다. |
| 원본 제품과 활성 조건·팝업·결과가 완전히 같다고 판정 | **0/400** | 연결 선언이나 과거 입력 성공을 동등성 판정에 사용하지 않았다. |

현재 `desktop/keyboard-defaults.cjs`와 확장 키 등록을 정적으로 대조한 결과, 318행은 입력과 명령이 같은 Desktop 선언을 가리킨다. 4행은 확장 선언, 4행은 숫자 키 0~9를 만드는 Desktop 선언, 4행은 두 번 Ctrl 제스처를 처리하는 조건부 선언이다. 62행은 Code OSS의 기본 입력 명령을 보존하지만 **해당 키가 최종 설치본에서 우선 적용되는지는 미확인**이다. 마우스 제스처 8행도 설치본의 포인터 동작을 따로 확인해야 한다. 이 수치들은 실행 성공 개수가 아니다.

같은 제품에서 하나의 키를 여러 동작이 공유하는 조합은 16그룹이다. 예를 들어 `Ctrl+D`는 편집기 복제와 Diff 비교에서, `F7`은 디버그 진입과 Diff 다음 차이에서 사용된다. [원장 `contextCollisionReview`](keymap-current-audit-20261202.json)에는 해당 행과 선언 조건을 적었다. 서로 다른 포커스에서 정상적으로 갈라질 수 있으므로 이를 확인된 충돌 결함으로 세지 않았다.

다음 설치 검사는 같은 0.28.1 빌드에서 원본과 Rocketbrain의 **포커스·모드·선택 상태**를 맞추고 키를 누른 뒤 팝업·이동 위치·취소·오류·성공 결과를 기록한다. 프로젝트 열기와 도구창, Java 탐색·리팩터링, SQL 편집기·DB 탐색기·결과 그리드, 디버거와 Diff 순서로 진행한다. 기존 파일의 `desktop.version`은 0.24.0 시점 정보이며 0.28.1의 400개 재검증을 뜻하지 않는다.
