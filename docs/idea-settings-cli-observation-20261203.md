# IntelliJ Settings 진입 CLI 관찰 (2026-12-03)

먼저 Craft Anything CLI 0.6.1의 `--clean-room --allow-run native-window-capture`로 설치된 IntelliJ IDEA 2026.3을 실행했다. 대상은 별도 IntelliJ 설정 프로필과 합성 POM 폴더 `synthetic-pom`이다. 보조 PowerShell 입력은 새 `idea64.exe`의 설치 경로·시작 시각·정확한 창 제목·PID·HWND 소유자를 확인한 뒤 해당 창에만 게시했다. 원본 코드·바이너리·화면 자산, 사용자 프로젝트·계정은 읽지 않았다. Craft는 촬영 뒤 자신이 시작한 프로세스를 종료했으며 `idea64.exe`가 남지 않은 것을 확인했다.

| 단계 | 직접 확인한 결과 | 로컬 증거 |
| --- | --- | --- |
| 합성 폴더 열기 | `Trust and Open Project 'synthetic-pom'?` 창이 나타났다. 내부 UI Automation 트리는 루트 `SunAwtDialog` 1개만 노출했다. | Craft `ev_617ae686857a351c4c9c2ddfba8adfc14695311288cd35eb14ef795d5c6a22f4`; `research/captures/idea-settings-20261203/baseline.png`; SHA-256 `9b5a97bfebf76f02705ed9d35b88f2fe859cb475c04e4579c8dd778c1d4312b5` |
| 신뢰 창 기본 초점에서 Enter | 정확한 제목·소유 PID의 신뢰 창에 Enter 키 다운/업 메시지를 게시했다. 3초 뒤 신뢰 창이 사라졌고 합성 POM의 Project 창이 열렸다. | `trust-enter-result.json`; Craft `ev_4305266c8b73de95ff4cfbbc0a1cd39b95c17532d068ac4cd8a4b3fc10d9a713`; `after-trust-enter.png`; SHA-256 `c39620f4dee9b8ef64b115ac7dc7aadbb48887f7d61c8b8a158787516147cf8a` |
| Project 창에서 Ctrl+Alt+S | 다시 연 합성 폴더의 신뢰 창을 Enter로 닫고 `synthetic-pom` 주 창의 소유 PID·HWND를 확인했다. Ctrl·Alt·S 키 메시지 여섯 개의 게시 호출은 모두 성공을 반환했지만, 45초 뒤 Craft 화면은 Project 창 그대로였고 Settings 창은 보이지 않았다. | `settings-run-trust-result.json`, `settings-key-result.json`; Craft `ev_c4489578db534815867f9b8fb9051d5dcfcd6bdd96b63dc0563cbd1673beb2d2`; `settings-key-capture.png`; SHA-256 `0093b483ce4996248710f4732bc897fadeffd6cb6dc89a5ad5f72a1a1685ebc3` |
| Project 창의 상단 톱니 위치 클릭 | 같은 대상 검사를 거쳐 클라이언트 `(1051,21)`에 이동·마우스 다운·업 메시지를 게시했고 세 호출은 성공을 반환했다. 47초 뒤 화면은 Project 창 그대로였다. 버튼 동작이나 Settings 팝업 열림을 확인하지 못했다. | `gear-trust-result.json`, `gear-click-result.json`; Craft `ev_efa58a997bb13e6f0686e9333513025633a8cf71493b99e6c8963a23acd05718`; `gear-click-capture.png`; SHA-256 `c39620f4dee9b8ef64b115ac7dc7aadbb48887f7d61c8b8a158787516147cf8a` |

메시지 게시 성공은 IntelliJ가 해당 단축키나 클릭을 처리했다는 뜻이 아니다. 이 첫 실행에서 **Settings 내부의 직접 관찰은 0건**이었다. Windows 세션에 LockApp·LogonUI 프로세스가 있었지만 입력이 화면을 바꾸지 않은 원인은 확정하지 않았다.

## 잠금 해제 뒤 재관찰

사용자가 Windows 잠금을 해제한 뒤 같은 격리 설정과 합성 POM을 다시 열었다. Craft CLI `runtime-ui-read`로 새 PID `39260`의 창과 소유 범위를 확인하고, 해당 창을 전경으로 만든 뒤 메뉴를 눌렀다. 원본 앱의 내부 파일이나 코드는 읽지 않았다. Craft의 Windows UI Automation은 IntelliJ 내부 설정 컨트롤을 노출하지 않아, Craft가 기록한 대상 창·팝업의 화면 영역만 별도로 촬영했다. 아래 화면 값은 이 제한된 실제 화면의 시각 관찰이다.

| 단계 | 직접 확인한 결과 | 로컬 증거 |
| --- | --- | --- |
| 상단 톱니 메뉴 | 전경의 정확한 IntelliJ 창에서 톱니를 누르자 같은 PID의 `SunAwtWindow` 팝업(261×301)이 열렸다. `Update 10 Plugins…`, `Run Anything…`, `Project Structure…` (`Ctrl+Alt+Shift+S`), `Settings…` (`Ctrl+Alt+S`), `Plugins…`, `Backup and Sync… Off`, `Theme…`, `Keymap…`, `View Mode…`, `Customize Main Toolbar`가 위에서 아래로 보였다. | Craft UI `ev_b841a14220ee2972c030cbe38cf89935df25eb94819e87d8eec83f68d3c8b434`; `persistent/gear-popup-screen.png`; SHA-256 `cba111f014a63adfd036951331343197bf0555576f280727ac4ae955eeebaf36` |
| `Settings…` 메뉴 행 | 관찰한 메뉴 행을 직접 눌렀다. Craft UI에 같은 PID의 `Settings – synthetic-pom` 대화창(900×700)이 나타났다. 왼쪽 설정 트리와 검색, 오른쪽 Appearance, 하단 `OK`·`Cancel`·비활성 `Apply`가 보였다. Appearance에는 Theme `Islands Dark`, `Sync with OS`, Editor color scheme, `Compact mode`, `Keep popups open for toggle items`, Main menu `Hide under Hamburger Button` 등이 보였다. | Craft UI `ev_aa3e2d0eeb6a10fedfa1e0f33f65d783a2f6844004ebff71bf68a08c95cf8b9d`; `persistent/settings-initial-screen.png`; SHA-256 `e39117a3194b82374cf875b54088be59fd3551e04f70bde78f1e87532dbd6961` |
| Keymap | Settings 트리의 Keymap을 눌렀다. 선택된 키맵 `Windows`, 동작 검색, Editor Actions·Main Menu·Tool Windows·External Tools·Version Control Systems·External Build Systems·Debugger Actions·Macros·Intentions·Quick Lists·Plugins·Other 트리가 보였다. 키맵 수정·저장 효과는 시험하지 않았다. | `persistent/keymap7/after-screen.png`; SHA-256 `b46cd231a413c847fb93cb1bacb69ee94c35fd49b47be4153eec3453b81e839c` |
| Editor > General > Appearance | 트리를 차례로 펼쳐 해당 페이지를 눌렀다. Caret blinking `500` ms, `Use smooth caret blinking`, `Use block caret`, `Show line numbers: Absolute`, `Show method separators`, `Show indent guides`, `Show whitespaces` 등이 보였다. 각 옵션의 변경 결과는 시험하지 않았다. | `persistent/editor-appearance/after-screen.png`; SHA-256 `5621fff611e0ca0c861a2f49921554c55eaa9e719a7382fbeeff9029d87ef06b` |
| Cancel | 설정값을 바꾸지 않은 상태에서 하단 Cancel을 눌렀다. 다음 Craft UI 읽기에서 `Settings` 대화창이 사라졌다. | `persistent/cancel/result.json`; Craft UI `ev_a1b83bf37f9d317f57c9fabed7f3b2cea7e3e00743ba87b0b373fa583e2630be` |

잠금 해제 뒤 전경 확인과 실제 키 입력으로 `Ctrl+Alt+S`도 다시 시도했지만 Settings 창은 열리지 않았다. 따라서 메뉴에 표시된 단축키는 확인했으나 이 시도의 **키 작동은 미확인**이다. Editor Tabs로 이동하는 도중 보조 스크립트가 입력하지 않은 `an`이 검색창에 나타나 트리 위치가 바뀌었다. 입력 원인을 확인하지 못해 Editor Tabs 화면은 직접 관찰로 세지 않았다. `View Mode…`는 메뉴 행만 확인했고 내부 선택지는 열지 않았다. Apply의 활성·저장, 설정 변경 뒤 Cancel의 폐기, 재시작 보존도 미관찰이다. [공식 문서 기반 컨트롤 원장](idea-ui-settings-controls-20261203.json)의 226행 전체를 직접 관찰한 것으로 계산하지 않는다. 원시 캡처와 입력 JSON은 Git에서 제외한 `research/captures/idea-settings-20261203/`에만 있다. 원본 PID `39260`은 작업 뒤 종료했고 `idea64.exe`가 0개인 것을 확인했다.
