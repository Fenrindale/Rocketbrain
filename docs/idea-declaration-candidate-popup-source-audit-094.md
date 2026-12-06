# IntelliJ 선언 이동 후보 팝업 소스 감사

2026-12-05. 기준 소스 `5df142da`. Windows 잠금 해제 알림 전이라 원본 IntelliJ IDEA와 Rocketbrain 설치본에 새 입력을 보내지 않았다. 원본 코드·바이너리·자산은 조사하지 않았다.

## 근거

- [IntelliJ IDEA 2026.3 소스 탐색 도움말](https://www.jetbrains.com/help/idea/navigating-through-the-source-code.html)은 `Ctrl+B` 선언 이동과 `Ctrl+Alt+Left` 뒤로 가기를 설명한다. [Windows 기본 키맵](https://www.jetbrains.com/help/idea/reference-keymap-win-default.html)은 Go to Declaration or Usages에 `Ctrl+B`를 배정한다.
- [기존 Craft 관찰](idea-ctrl-click-observation-20261202.md)은 직접 만든 Maven 프로젝트의 호출 한 곳에서 Ctrl+호버 선언 미리보기, Ctrl+클릭으로 별도 탭 이동, `Ctrl+Alt+Left` 복귀를 확인했다. 여러 정의·오버로드·외부 라이브러리 대상은 관찰하지 않았다.
- [IntelliJ TypeScript 도움말](https://www.jetbrains.com/help/idea/typescript-support.html)은 선언 위에서 Ctrl+B를 눌렀을 때 사용처 목록 팝업, 필터 툴바, Enter 선택을 설명한다. 이 문서만으로 Java의 후보 목록 배치와 동작을 단정할 수 없다.

## 현재 소스와 미확인 관문

| 관문 | 확인된 소스 경로 | 원본·설치본 비교 상태 |
| --- | --- | --- |
| Ctrl+호버·클릭 | Code OSS의 Java 링크 제스처를 Windows Ctrl로 고정하고, 정의 공급자가 응답하면 네이티브 이동을 요청한다. | 원본 단일 사례만 관찰. 현재 사용자 설치본의 클릭은 실패 보고 상태이며 재현 입력 전이다. |
| Ctrl+B 단일 선언 | `rocketbrain.goToDeclarationOrUsages`가 정의 공급자 결과를 `editor.action.goToLocations`에 전달한다. Java 편집기에 `editor.action.revealDefinition` 키 등록도 있어 실제 우선순위를 설치본에서 확인해야 한다. | 소스 시험만 통과. 원본 단일 Ctrl+B 입력과 설치본 결과를 같은 조건에서 비교하지 않았다. |
| 여러 선언 후보 | 공급자의 복수 위치를 버리지 않고 Code OSS `goToLocations`의 `peek` 경로에 보낸다. 이번 소스 시험은 두 후보가 그대로 전달되는 것을 확인했다. | IntelliJ Java 후보 목록의 위치·행·미리보기·화살표·Enter·Escape·포커스 복귀와 Code OSS Peek 차이를 아직 관찰하지 않았다. 동등성 미판정. |
| 선언에서 사용처 | 현재 Ctrl+B 경로는 참조 공급자를 호출한 뒤 Code OSS `peekLocations`를 연다. 별도의 Show Usages 명령에는 독립 팝업이 있지만 이 경로에 연결되지 않았다. | 원본 Java 선언에서의 팝업과 필터·선택 결과를 관찰하지 않았다. |
| 뒤로 가기 | `desktop/keyboard-defaults.cjs`는 `Ctrl+Alt+Left`를 `workbench.action.navigateBack`에 배정한다. | 기존 원본 단일 사례는 확인. 0.93 설치본에서 실제 키·탭 유지·캐럿 복귀는 미확인. |

소스 시험 `node --test test/declaration-or-usages.test.js`는 **7/7** 통과했다. 이 시험은 후보 전달 계약을 확인한 것이며 화면의 실제 팝업, 클릭 또는 키 입력 검증이 아니다.

잠금 해제 뒤 공개 시험 프로젝트에 선언 후보 둘이 생기는 사례를 준비하고, 원본과 0.93 이상 격리 설치본에서 동일한 호출·창 크기·포커스 상태로 Ctrl+호버, Ctrl+클릭, Ctrl+B, 위·아래·Enter·Escape, Ctrl+Alt+Left를 각각 기록한다. 단일 대상과 복수 대상, 선언 위치의 사용처 팝업을 별도 경로로 세며 첫 실패 관문을 고친다.
