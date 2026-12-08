# Desktop 0.162.0 설치 후보

2026-12-08 기준. 현재 r2 후보는 이름 붙인 Java·Database 배치와 Project·Run·Database Explorer의 보기 방식, 분리 창 상태 및 위치 복원, Windows 기본 창 제어와 겹치지 않는 상단 버튼 배치를 담은 `codex/source-layout-162`의 `a3938d551be376fbfc105f6df904c518ceb6c50c`를 포함한다.

| 항목 | 확인 결과 |
| --- | --- |
| 고정 기반 ZIP | VSCodium 1.143.17232, SHA-256 `a1090868af8ac0ac04c22d79fdd02246fa115a78daf38a741d8db06df1753c1d` |
| 내장 확장 | `rocketbrain-0.305.21.vsix`, 41개 파일·ZIP CRC·빌드 원본 일치, SHA-256 `69943b890c19fb67a3c2212e955d7bd805d90e99d9eee2b1358418dfc428f9c9` |
| 패치된 Workbench | SHA-256 `1bd3c915bdf6c9ca71cf1c019310a74d07463deb034dc90dcacbccb40e137e3d` |
| r2 설치 파일 | `RocketbrainDesktop-0.162.0-win32-x64-setup.exe`, 219,146,069바이트, SHA-256 `0fcd949862552683ef9414ccbeb2a9d9882a7b866e3e2b78656e60b3f3d94a9f` |
| r2 업데이트 JSON | `RocketbrainDesktop-0.162.0-win32-x64-update.json`, SHA-256 `2a7f0e63bcb50df3be5975c51c66db6ed61d4ff34084e76b0ada8cced5d8cdf8` |

현재 후보 산출물은 `D:\Workspace\Rocketbrain-candidates-162\package-r2`에 있다. 설치 파일·영수증·업데이트 JSON에 기록된 설치 파일 해시가 일치한다. 임시 staging 폴더는 정리됐다. Craft Anything CLI로 새 VSIX의 41개 엔트리를 확인했다.

소스의 배치 화면 테스트 423개는 통과했다. **r1 설치본은 수락하지 않았다.** r1 파일 SHA-256은 `9c68df6a5a2fdb3a8e369e82dcf072f7cf0a14e8a9b4e3c1a1ccb448e2333190`이며 별도 `package-r1` 폴더에 보관한다. 1600px 폭 시험 창에서 상단 Database Mode 버튼이 Windows 기본 최소화 버튼 영역과 겹쳐, 버튼 가운데를 누르면 앱이 최소화됐다. 같은 새 QA 프로필에서 Java의 첫 `Skip Import` 뒤 Database Mode 진입 시 `Import Settings`가 다시 나타났고 두 번째 `Skip Import` 뒤 Database 화면이 열렸다.

그 뒤 r1 설치본의 Database 화면에서 `Window > Layouts > Save Current Layout as New`로 `a`를 저장했다. Database Explorer의 `Options > View Mode > Float`를 누르자 456×927 별도 창이 열렸고, 창을 x1400 위치로 옮긴 뒤 `Window > Layouts > a > Apply`를 눌렀다. Explorer의 원래 왼쪽 도킹과 트리 콘텐츠가 복원되고 별도 창이 닫힌 것을 직접 확인했다. 이어 상단 Database Explorer 버튼으로 숨긴 뒤 다시 `Window > Layouts > a > Apply`를 누르자 Explorer와 `Create Data Source` 내용이 왼쪽에 나타났다. 사설 캡처는 `research/captures/paired/rb-layout-01620-20261208/apply-a-after-hide-db`에 있다. 이 결과는 선택 설치본의 순서 검증이며, 원본 DataGrip에 같은 입력을 보낸 대조 결과는 아니다.

**r2 설치본의 선택 입력은 통과했다.** 설치된 Workbench 해시가 위 영수증의 `1bd3c915…`와 일치했다. 같은 QA 사용자 프로필에서 재시작한 뒤 Database 모드와 저장 배치 `a`가 유지됐다. Java Mode를 눌러 Java 화면으로 돌아온 뒤 Database Mode 버튼의 가운데를 누르자 앱이 최소화되지 않고 Database 화면이 열렸다. Java 화면의 Database Mode 프레임은 x1323–1413, Windows 최소화 버튼은 x1543–1588로 약 130px 떨어졌다. Database Explorer의 `Options > View Mode > Float`는 이전 r1에서 옮긴 x1392, y84 위치로 별도 창을 열었고, `Window > Layouts > a > Apply` 뒤 Explorer 내용이 왼쪽에 돌아오고 별도 창이 닫혔다. 사설 캡처는 `research/captures/paired/rb-layout-01620-r2-20261208/`에 있다.

같은 r2 설치본의 Java 화면에서 `Window > Layouts > Save Current Layout as New`로 배치 `j`를 저장했다. Project 헤더 `Options > View Mode > Float`를 누르자 456×927 별도 창이 열렸다. 창을 x1400 위치로 옮긴 뒤 `Window > Layouts > j > Apply`를 눌러 왼쪽 Project 트리가 다시 나타나고 별도 창이 닫힌 것을 확인했다. 사설 기록은 같은 캡처 폴더의 `r2-java-*`, `r2-project-*`, `r2-apply-j-from-float`다. 원본 IntelliJ에 같은 입력을 보낸 결과는 아니다.

**r2도 릴리스 수락에 실패했다.** Java 화면에서 Project 버튼으로 창을 숨긴 뒤 실제 `Alt+1` 키 입력은 입력 기록 4/4가 완료됐지만 Project 트리를 다시 열지 못했다. 저장 배치 적용의 성공과 단축키 진입의 성공을 같은 결과로 취급할 수 없다. 현재 소스의 `Alt+1`은 `rocketbrain.desktop.focusProjectToolWindow`를 호출하고, 도킹 상태의 명령 구현은 `rocketbrain.project.focus`만 실행한다. 숨긴 트리를 여는 단계가 이 경로에 없는지 수정 후 설치본에서 재검사해야 한다.

두 번째 설정 창은 우연한 재시도가 아니라 현재 소스의 의도된 모드별 상태다. `rocketbrainTitlebar.ts`의 `firstRunModeKey()`는 Java와 Database 완료 값을 분리하고, 모드 문맥 변경 시 `syncFirstRunMode()`가 새 모드의 완료 값을 검사한다. `test/desktop-workbench.test.js`도 Java에서 건너뛴 후 Database에서 다시 선택하는 동작을 명시적으로 검사한다. 원본 IntelliJ와 DataGrip은 서로 다른 제품의 첫 실행 설정 화면을 각각 갖지만, **한 앱에서 모드 전환 직후 두 번째 설정 창을 띄우는 흐름**의 동일 조건 수락은 없다. [원본 화면 관찰](datagrip-functional-inventory-20261202.md)과 [소스 요구사항](datagrip-first-run-055-source.md)을 기준으로 Java→Database와 역방향 첫 진입, 각 모드에서 완료 후 재진입·재시작, 가져오기 선택값의 공유 여부를 별도 판정해야 한다.

r2의 위 선택 입력은 설치본에서 확인했으나 `Alt+1` 실패 때문에 r2를 배포하지 않는다. Project의 다른 View Mode와 Run의 다섯 View Mode, 서로 다른 화면 크기, 다른 프로필의 배치 적용도 별도로 판정해야 한다. 원본 IntelliJ·DataGrip의 동일 입력 대조는 남았다. r1도 배포하지 않는다.
