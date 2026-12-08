# IntelliJ 124개 흐름: Rocketbrain 소스 연결 조사

기준 소스: `b5eae1f557dcd80ad30227cc67ff160d1528e12b`. [공식 흐름 계약](idea-124-acceptance-contracts-152.json) 124개를 [소스 대조 원장](idea-124-source-coverage-152.json)의 ID와 공식 URL·본문 해시로 연결했다. 이 조사는 Rocketbrain 소스의 명령 선언, 메뉴·도구창 등록, 동작 코드, 해당 동작의 테스트를 본다. 이후 브랜치에서 수정된 부분은 별도로 재검증해야 한다.

| 소스 상태 | 개수 | 의미 |
| --- | ---: | --- |
| `implemented-scope` | 1 | 직접 진입점, 코드, 동작 테스트가 제한된 범위에 함께 있다. |
| `partial` | 24 | 관련 경로가 있으나 계약의 일부 선택지·화면·결과 또는 연결이 빠져 있다. |
| `missing` | 3 | 개별 검색어·검색 범위가 기록된 소스 조사에서 직접 경로를 찾지 못했다. |
| `unknown` | 0 | 개별 조사 후에도 판단이 어려운 경우에 쓴다. |
| `not-reviewed` | 96 | 개별 명령·화면·구현 대조를 아직 마치지 않았다. |

이 개수는 기능 완성률이 아니다. 원본 IntelliJ 화면 관찰 0건, Rocketbrain 설치본 쌍 검증 0건, 동등성 승인 0건이다. `missing`은 기록한 검색 범위 안에서 직접 경로를 찾지 못했다는 뜻이며, 내장 Code OSS 전체에 해당 기능이 없다는 주장은 아니다. 문서 제목만으로 기본 `missing` 판정을 내리지 않았다.

## 먼저 연결할 P0 경로

1. **Services 도구창 (`IDEA-OFFICIAL-GAP-020`)**: 공식 진입점은 `View > Tool Windows > Services`다. [Java Services provider](../src/java/run-tools.js)는 `rocketbrain.java.servicesTool`을 등록하고 [데스크톱 버튼](../desktop/workbench/rocketbrainTitlebar.ts)은 이를 연다. 그러나 [확장 등록](../package.json)의 `contributes.views`에는 이 ID가 없고 DB Services만 있다. Java 모드의 도구창 등록을 잇고 버튼→구성·세션·출력 표시까지 통합 시험해야 한다. 기존 단위 시험은 provider와 버튼을 각각 시험한다.
2. **Create Test (`IDEA-OFFICIAL-GAP-001`)**: 클래스 위치에서 열리는 [생성 경로](../src/java/create-test-vscode.js)와 모달은 있다. 공식 문서가 설명하는 테스트 라이브러리 누락 시 `Fix` 경로는 현재 생성 흐름에 없다. 누락 의존성 안내·수정과 취소·재열기를 한 흐름으로 시험해야 한다.
3. **명시적 비교 (`IDEA-OFFICIAL-GAP-002`)**: [Project 비교 경로](../src/project-window-vscode.js)는 두 대상과 클립보드를 다룬다. 세 파일 비교와 임의 텍스트 비교 진입·결과 화면은 별도 계약으로 남는다.

위 Services 결손은 `b5eae1f5`의 **기본 확장 등록표** 기준이다. 독립 앱 포장 단계에는 당시에도 Java Run·Services view 추가 코드가 있었다. 현재 0.152 통합 브랜치는 기본 등록표와 독립 앱 프로필을 일치시켰고 두 경로의 중복·누락 소스 시험이 통과했다. 원본·설치본 화면 수락은 여전히 0건이다.

다른 P0 중 `IDEA-OFFICIAL-GAP-059`는 설정의 Updates 페이지와 Help의 확인 명령이 소스에 있다. `IDEA-OFFICIAL-GAP-130`은 외부 파일 변경·미저장 편집 충돌 선택지를 코드와 DOM 시험으로 확인한 유일한 `implemented-scope`이다. 어느 항목도 이번 조사에서 실제 설치본 또는 원본 UI와 대조해 승인하지 않았다.

`IDEA-OFFICIAL-GAP-118`의 Menus and Toolbars에서는 소스 시험이 추가·삭제·이동·복원·아이콘 변경과 새 창에서의 저장을 확인한다. 원장의 이전 설명에 있던 "이 기능이 없다"는 판단을 바로잡았다. 원본 앱의 전체 동작 범위와 화면 배치는 여전히 별도 대조가 필요하다.

원장은 각 흐름의 공식 URL·본문 SHA-256, 소스 상태, 명령 등록 파일, 화면 진입 등록, 구현 파일, 시험 파일, 남은 차이를 담는다. `node scripts/check-idea-124-source-coverage-152.mjs`로 124개 ID·근거 경로·상태·미승인 표식을 검사한다.
