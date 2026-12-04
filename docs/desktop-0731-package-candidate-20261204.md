# Desktop 0.73.1 격리 설치 후보

2026-12-04. Java `Ctrl+Alt+F7` 사용처 목록을 이동 가능한 Workbench 팝업에 연결하고, 반복 키·필터·100건씩 추가·Find 이동을 유지했다. 팝업 버튼에 초점이 있을 때 Enter가 결과 이동을 가로채는 문제와 열리는 중 닫힘이 유실되는 문제를 회귀 시험으로 고쳤다. Project `Space`의 원본·설치본 입력 검사 도구도 준비했다. 소스 후보는 내장 확장 **0.224.1**, Desktop **0.73.1**이다. GitHub Release에는 게시하지 않았다.

| 검수 대상 | 로컬 결과 |
| --- | --- |
| 확장 VSIX | `D:\Workspace\Rocketbrain-source-070\rocketbrain-0.224.1.vsix`; SHA-256 `a77696f9a8b14a7d623dc96348eb7aef9cc443086eefbd9ee1f27bf4b9052370`; 선언된 41개 파일의 내용과 ZIP CRC 확인 |
| 설치 파일 | `D:\Rocketbrain-CodeOSS\artifacts\desktop-0731-source-candidate-20261204\RocketbrainDesktop-0.73.1-win32-x64-setup.exe`; 218,676,305바이트; SHA-256 `98d7899ca983c8e1d6a3b400fe5990c2cf3dce7ff97ead645b8bb8377cc484ef` |
| 격리 설치 | `D:\Rocketbrain-CodeOSS\qa-install-0731-candidate`; `.rocketbrain-isolated` 표식과 `Rocketbrain.exe` 확인 |
| 설치 내용 | 제품 0.73.1, 내장 확장 0.224.1, Workbench SHA-256 `aec105f1ceb532d71fdb1271f6e7b5c91387f010683ff871411da8d761d30300`, 내장 manifest SHA-256 `602f2fbb6d1b16a0b3ab99916d4f4ff467b314a30b25230a23911d3e649ea614`가 패키지 영수증과 일치 |

통합 소스 시험은 Workbench·Java 사용처·키맵·Project·Search Everywhere·PostgreSQL 그리드·원본 입력 도구 계약 **264건 중 263건 통과·조건부 건너뜀 1건·실패 0건**이었다. 빌드, P0 소스 감사, 요구사항 원장 일관성 검사도 통과했다. 먼저 만들었던 0.73.0 파일은 Enter 충돌과 팝업 열기·닫기 경쟁 상태를 발견해 설치 검수·배포에 쓰지 않고 이 후보로 대체했다.

Windows 잠금 해제 연락 전이라 Craft Anything CLI의 원본 화면 관찰과 Rocketbrain 설치본의 키·마우스 입력은 하지 않았다. 원본 사용처 화면 `P0-SCREEN-007`의 배치·포커스·드래그 동작은 미관찰이고 Project `Space` 입력 도구도 실행 전이다. 동일 조건 화면 수락은 **0/322**, DB 공급자 연결 수락은 **0/357**이다. [사용처 소스 범위](idea-show-usages-floating-source-077.md) · [원본 Project 입력 도구](idea-project-space-input-077.md) · [설치본 Project 입력 도구](project-space-installed-probe-077.md)
