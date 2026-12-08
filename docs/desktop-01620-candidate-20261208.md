# Desktop 0.162.0 설치 후보

2026-12-08 기준. 현재 r3 후보는 이름 붙인 Java·Database 배치와 Project·Run·Database Explorer의 보기 방식, 분리 창 상태 및 위치 복원, Windows 기본 창 제어와 겹치지 않는 상단 버튼, Project 단축키 진입 보강을 담은 `codex/source-layout-162`의 `4f160d786137da3a4d39528250f2215dc52761a9`를 포함한다.

| 항목 | 확인 결과 |
| --- | --- |
| 고정 기반 ZIP | VSCodium 1.143.17232, SHA-256 `a1090868af8ac0ac04c22d79fdd02246fa115a78daf38a741d8db06df1753c1d` |
| 내장 확장 | `rocketbrain-0.305.21.vsix`, 41개 파일·ZIP CRC·빌드 원본 일치, SHA-256 `69943b890c19fb67a3c2212e955d7bd805d90e99d9eee2b1358418dfc428f9c9` |
| 패치된 Workbench | SHA-256 `556cb1f98cf4fc081f41cb2dcb23d4f3b14a46604ee9132dc5ed810d1202b063` |
| r3 설치 파일 | `RocketbrainDesktop-0.162.0-win32-x64-setup.exe`, 219,146,068바이트, SHA-256 `89506b921d8e1af5ff554214966a3d5f6b9d7eb6af6825a6d8789b1ff26c9908` |
| r3 업데이트 JSON | `RocketbrainDesktop-0.162.0-win32-x64-update.json`, SHA-256 `d689b9e1f66d4357a47c7a6f00961be4dff47e2808b0cfa77b4085167eb67fe8` |

현재 후보 산출물은 `D:\Workspace\Rocketbrain\_local\from-workspace\Rocketbrain-candidates-162\package-r3`에 있다. 설치 파일·영수증·업데이트 JSON에 기록된 설치 파일 해시가 일치한다. 검증에 쓴 격리 설치본은 현재 `D:\Workspace\Rocketbrain\_local\from-d-root\Rocketbrain-CodeOSS\qa-install-01620-r3-20261208`에 보관하며 Workbench 해시가 영수증과 일치했다. 임시 staging 폴더는 정리됐다. Craft Anything CLI로 새 VSIX의 41개 엔트리를 확인했다.

기존 소스의 배치 화면 테스트 423개와 r3 단축키 수정 집중 테스트 5개가 통과했다. r3 소스의 Windows 공개 CI 두 실행도 통과했다. **r1 설치본은 수락하지 않았다.** r1 파일 SHA-256은 `9c68df6a5a2fdb3a8e369e82dcf072f7cf0a14e8a9b4e3c1a1ccb448e2333190`이며 별도 `package-r1` 폴더에 보관한다. 1600px 폭 시험 창에서 상단 Database Mode 버튼이 Windows 기본 최소화 버튼 영역과 겹쳐, 버튼 가운데를 누르면 앱이 최소화됐다. 같은 새 QA 프로필에서 Java의 첫 `Skip Import` 뒤 Database Mode 진입 시 `Import Settings`가 다시 나타났고 두 번째 `Skip Import` 뒤 Database 화면이 열렸다.

그 뒤 r1 설치본의 Database 화면에서 `Window > Layouts > Save Current Layout as New`로 `a`를 저장했다. Database Explorer의 `Options > View Mode > Float`를 누르자 456×927 별도 창이 열렸고, 창을 x1400 위치로 옮긴 뒤 `Window > Layouts > a > Apply`를 눌렀다. Explorer의 원래 왼쪽 도킹과 트리 콘텐츠가 복원되고 별도 창이 닫힌 것을 직접 확인했다. 이어 상단 Database Explorer 버튼으로 숨긴 뒤 다시 `Window > Layouts > a > Apply`를 누르자 Explorer와 `Create Data Source` 내용이 왼쪽에 나타났다. 사설 캡처는 `research/captures/paired/rb-layout-01620-20261208/apply-a-after-hide-db`에 있다. 이 결과는 선택 설치본의 순서 검증이며, 원본 DataGrip에 같은 입력을 보낸 대조 결과는 아니다.

**r2 설치본의 선택 입력은 통과했다.** 설치된 Workbench 해시가 r2 영수증의 `1bd3c915…`와 일치했다. 같은 QA 사용자 프로필에서 재시작한 뒤 Database 모드와 저장 배치 `a`가 유지됐다. Java Mode를 눌러 Java 화면으로 돌아온 뒤 Database Mode 버튼의 가운데를 누르자 앱이 최소화되지 않고 Database 화면이 열렸다. Java 화면의 Database Mode 프레임은 x1323–1413, Windows 최소화 버튼은 x1543–1588로 약 130px 떨어졌다. Database Explorer의 `Options > View Mode > Float`는 이전 r1에서 옮긴 x1392, y84 위치로 별도 창을 열었고, `Window > Layouts > a > Apply` 뒤 Explorer 내용이 왼쪽에 돌아오고 별도 창이 닫혔다. 사설 캡처는 `research/captures/paired/rb-layout-01620-r2-20261208/`에 있다.

같은 r2 설치본의 Java 화면에서 `Window > Layouts > Save Current Layout as New`로 배치 `j`를 저장했다. Project 헤더 `Options > View Mode > Float`를 누르자 456×927 별도 창이 열렸다. 창을 x1400 위치로 옮긴 뒤 `Window > Layouts > j > Apply`를 눌러 왼쪽 Project 트리가 다시 나타나고 별도 창이 닫힌 것을 확인했다. 사설 기록은 같은 캡처 폴더의 `r2-java-*`, `r2-project-*`, `r2-apply-j-from-float`다. 원본 IntelliJ에 같은 입력을 보낸 결과는 아니다.

Java 화면에서 Project 버튼으로 창을 숨긴 뒤 실제 `Alt+1` 키 입력 기록은 4/4였다. 처음에는 열림 여부를 실패로 판정했으나 원본 캡처를 다시 확인하니 입력 전에는 Project Tree가 없고 입력 후에는 왼쪽에 `Tree Project` 439×801이 나타났다. **r2의 Alt+1은 선택 입력에서 복원 성공**으로 정정한다. 코드의 `rocketbrain.project.focus` 호출 경로는 별도로 보강했으며 수정 설치본에서도 재검사한다.

**r3 설치본에서도 Alt+1을 실제 입력해 통과했다.** Java 모드의 왼쪽 Project가 숨겨진 상태에서 입력 전 Project Tree 0개, Alt+1 입력 기록 4/4, 입력 후 왼쪽 `Tree Project` 439×801이 확인됐다. 같은 세션에서 왼쪽 Project 버튼을 직접 눌러 숨긴 뒤 다시 Alt+1을 보내도 입력 4/4와 Tree Project 0→1 복원을 확인했다. 사설 증거는 `research/captures/paired/rb-layout-01620-r3-20261208/r3-alt1-project`, `r3-hide-project`, `r3-alt1-reopen-after-hide`에 있다.

r3에서 Java→Database 상단 버튼 가운데를 누르면 Database Explorer와 Welcome이 나타났고, Database→Java를 누르면 Project Tree와 Java 배치가 나타났다. `r3-switch-database`와 `r3-switch-java` 기록의 세 화면 단계에서 창 크기가 유지되고 Windows 최소화가 발생하지 않았다. 이 선택 입력도 원본 두 제품과 짝지은 판정은 아니다.

두 번째 설정 창은 우연한 재시도가 아니라 현재 소스의 의도된 모드별 상태다. `rocketbrainTitlebar.ts`의 `firstRunModeKey()`는 Java와 Database 완료 값을 분리하고, 모드 문맥 변경 시 `syncFirstRunMode()`가 새 모드의 완료 값을 검사한다. `test/desktop-workbench.test.js`도 Java에서 건너뛴 후 Database에서 다시 선택하는 동작을 명시적으로 검사한다. 원본 IntelliJ와 DataGrip은 서로 다른 제품의 첫 실행 설정 화면을 각각 갖지만, **한 앱에서 모드 전환 직후 두 번째 설정 창을 띄우는 흐름**의 동일 조건 수락은 없다. [원본 화면 관찰](datagrip-functional-inventory-20261202.md)과 [소스 요구사항](datagrip-first-run-055-source.md)을 기준으로 Java→Database와 역방향 첫 진입, 각 모드에서 완료 후 재진입·재시작, 가져오기 선택값의 공유 여부를 별도 판정해야 한다.

r2의 위 선택 입력과 r3의 Alt+1·양방향 모드 전환은 설치본에서 확인했다. Project의 다른 View Mode와 Run의 다섯 View Mode, 서로 다른 화면 크기, 다른 프로필의 배치 적용도 별도로 판정해야 한다. 원본 IntelliJ·DataGrip의 동일 입력 수락은 **0/322**로 남았다. r1은 배포하지 않는다.

`desktop-v0.162.0` 개발 릴리스를 [GitHub Releases](https://github.com/Fenrindale/Rocketbrain/releases/tag/desktop-v0.162.0)에 게시했다. 태그의 소스 커밋은 `c95ca2fef046f31ef50f52b77ad187e0530e517f`다. 공개 설치 파일은 219,146,068바이트·SHA-256 `89506b921d8e1af5ff554214966a3d5f6b9d7eb6af6825a6d8789b1ff26c9908`, 공개 업데이트 JSON은 354바이트·SHA-256 `d689b9e1f66d4357a47c7a6f00961be4dff47e2808b0cfa77b4085167eb67fe8`로 로컬 r3 파일과 일치한다. 게시 사실은 선택 설치본 입력 범위와 구분한다.
