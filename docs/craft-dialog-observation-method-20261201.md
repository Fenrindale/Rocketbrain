# Craft CLI 내부 대화창 관찰 경로 시험

2026-12-01, Windows에서 Craft Anything CLI 0.6.1의 `--clean-room native-window-capture`가 앱을 시작한 뒤 화면을 찍기 전까지, 별도 명령줄 보조 도구로 **독립 시험 앱**의 상태를 바꿀 수 있는지 확인했다. 이후 사용자 설정과 분리한 IntelliJ IDEA 시험 프로필에도 비파괴적인 Settings 단축키만 적용해 한계를 확인했다. DataGrip 내부 조작에는 적용하지 않았다. 원본 코드·바이너리·리소스를 읽지 않았다.

## 확인한 방법과 결과

1. 자체 WinForms 시험 앱을 PowerShell GUI 프로세스로 만들었다. 이 앱은 `F5`를 받으면 `Probe Settings` 모달을 열고 시험용 마커를 기록한다. 시험 파일은 공개 저장소에서 제외되는 `research/captures/dialog-probe/`에 있다.
2. Craft CLI에 이 프로세스 실행 경로, 15초 대기, PNG와 UI 트리의 저장 위치를 전달했다. Craft 실행 전 별도 PowerShell 보조 프로세스를 `-WindowStyle Hidden`으로 시작했다. 보조 프로세스는 시험 앱의 고유한 창 이름이 나타날 때까지 기다렸다가 그 창의 `MainWindowHandle`에 `F5`의 `WM_KEYDOWN`/`WM_KEYUP` 메시지를 보냈다. 다른 앱으로 포커스를 옮기지 않았다.
3. 앱의 마커가 실제 `F5` 처리와 모달 생성을 확인했다. Craft 증거 `ev_8249a26093966ab0498ddce1ebdf08b87212def568676fa486917874f23d8eea`의 UI 트리에도 `Probe Settings` 창과 확인 버튼·본문이 나타났다.
4. **Craft PNG는 주 창만 담고 모달의 픽셀을 담지 않았다.** 주 창이 비활성인 상태는 보였으나, 대화창 내부 배치의 스크린샷으로 사용할 수 없다. UI 트리에 노출되는 컨트롤이 있는 경우에만 대화창 텍스트·역할을 읽을 수 있다.
5. 별도 숨김 CLI 보조 프로세스가 제목이 정확히 `Probe Settings`인 모달 창만 찾아 Win32 `PrintWindow`로 렌더링했다. 같은 Craft 실행 중 289×140 PNG(`research/captures/dialog-probe/modal-craft-run.png`)를 얻었고, 열려 있는 다른 창이나 전체 바탕화면은 캡처하지 않았다. 이 결과는 자체 시험 앱의 모달 레이아웃을 시각적으로 확인했다는 증거다.

`Start-Job` 안에서 Craft를 호출한 첫 시도는 GUI 창을 찾지 못했다. 직접 Craft를 실행하고 별도 보조 프로세스를 먼저 띄우는 경로에서만 위 결과를 확인했다. 이 차이는 PowerShell 작업의 화면 세션이나 실행 방식 영향일 수 있으며 원인은 판정하지 않았다.

재사용 보조 스크립트는 `scripts/capture-reference-dialog.ps1`이다. JSON 요청에 실행 파일의 **절대 경로**, 주 창과 대화창의 **정확한 제목**, 대상 프로세스가 시작된 시간의 하한(`not_before_utc`), 가상 키 코드, 출력 PNG를 전달한다. 스크립트는 경로·시작 시간·제목이 맞는 새 프로세스가 **정확히 하나**일 때만 그 프로세스가 소유한 HWND로 키 메시지를 보낸다. 정확한 대화창도 같은 PID에서 하나만 발견되어야 그 HWND를 렌더링한다. 바탕화면 전체를 찍거나 다른 창에 포커스를 옮기는 대체 동작은 없다.

요청 JSON의 필수 키는 `expected_process_path`, `expected_main_window_title`, `dialog_window_title`, `virtual_key_code`(Windows VK 번호), `modifier_virtual_key_codes`(반드시 `[]`), `not_before_utc`(ISO 8601), `output_png`(존재하지 않는 절대 파일 경로), `wait_secs`다. `powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/capture-reference-dialog.ps1 -RequestPath <request.json>` 형태로 실행한다. Craft가 창을 시작하기 **직전**에 보조 프로세스를 숨김 창으로 시작하고, Craft 명령은 호출 셸에서 직접 실행해야 한다.

자체 시험 앱에서 이 재사용 스크립트를 Craft와 동시에 실행해 모달 PNG의 SHA-256 `8390b0ecaf4112ff2d71d5a2d59fbb2f9920c19b8a416a8bd692b3cc962a7474`를 확인했다. 반대로 주 창 제목을 일부러 다르게 지정하자 오류로 끝났고, 키 처리 마커와 PNG는 모두 생성되지 않았다. 이 검증은 **수정키 없는 단일 `F5`**에 한정된다. 격리 IntelliJ에서 수정키 조합이 실패한 뒤에는 보조 스크립트가 수정키 입력을 거부하도록 제한했다.

## 격리 IntelliJ 시험과 한계

[JetBrains 공식 경로 분리 방법](https://support.jetbrains.com/hc/en-us/articles/40501983422098-Changing-IDE-default-directories-used-for-config-plugins-and-caches-storage)의 `IDEA_PROPERTIES`를 사용해 설정·캐시·플러그인·로그를 D 드라이브 시험 경로로 나눴다. Craft가 이 프로필의 첫 Import Settings(`ev_72314f6a40d80f611c14b31652e3626e5930337deb3e41013b7bb2f337ca9de2`)와 다음 실행의 빈 Home(`ev_e3e3915e63236b73055ff3029ea22ca476814d231bae284996e514098fa4fcd1`)을 촬영했다. 사용자 최근 프로젝트는 이 프로필에 나타나지 않았다.

보조 스크립트의 첫 호출은 주 창 제목을 `IntelliJ IDEA`로 지정해 거부됐다. 실제 제목 `IntelliJ IDEA Home`으로 다시 실행하자 검증된 새 PID·HWND에 `Ctrl+Alt+S` 메시지를 게시했지만, Settings 창은 열리지 않았다. Craft 증거 `ev_34112b8b6de223ecb09f7d26bd1f19c332ef6f140bbe300b343f041e7436c521`의 화면에는 Home의 프로젝트 검색 입력에 `ss`가 남았다. **수정키가 Java UI에 전달된 것으로 볼 수 없으므로 이 보조 입력을 제품 관찰용 단축키로 사용하지 않는다.** 설정·DB를 바꾸는 동작은 없었고 시험 프로세스는 종료됐다.

## JetBrains 제품에 적용하기 전의 조건

- 모달 열기 성공은 **자체 시험 앱에 한정**된다. 격리 IntelliJ의 수정키 조합은 기대한 창을 열지 못했다. DataGrip Swing 입력은 시험하지 않았다.
- 기존 IntelliJ·DataGrip 캡처의 Windows UI Automation 트리는 시스템 창 컨트롤 8개만 보여 줬다. 내부 대화창을 열 수 있어도 입력 필드·버튼의 이름이 트리에 노출된다고 가정할 수 없다.
- Craft CLI 0.6.1의 `native-window-capture`는 실행한 앱의 주 창을 찍고 종료한다. 이번에 별도 CLI의 `PrintWindow`로 **자체 앱의 모달**을 찍었지만 JetBrains Swing 모달에서도 내용이 완전히 렌더링되는지는 미확인이다. 현재 Craft `runtime-ui-read`는 Windows에서 스크린샷을 반환하지 않는다.
- 실제 원본 앱에 적용한다면 사용자 세션을 건드리지 않는 별도 시험 프로필, 앱 미실행 확인, 파일·DB를 변경하지 않는 단축키, 실행 전후 창·프로세스 정리, 각 단계의 명시적 증거가 먼저 필요하다. 여러 앱을 동시에 조작하면 대상 창이 섞일 수 있다.

추가로 Win32 `SendInput`을 **대상 앱의 정확한 새 프로세스·경로·창 제목·HWND 소유권과 현재 전면 창이 모두 일치할 때만** 보내는 별도 CLI 시험을 `research/`에서 수행했다. IntelliJ는 격리 Home(`ev_5ab13cd68b132bffb5af41964328784625d4ade8ea5f45726d9974c186b553ca`)까지 열렸고 대상 소유권은 맞았지만 전면 창이 아니어서 입력을 보내지 않았다. DataGrip은 격리 첫 실행 41초 뒤에도 제목이 없는 로딩 창(`ev_88cbddd04153f36342ec0bece9b992de593a0c56c133716d612bb79e6a4696a9`)이어서 정확한 제목의 대상을 찾지 못했다. 두 경우 모두 입력은 **0건**이고 Settings 화면이나 모달 픽셀은 얻지 못했다. 두 시험 프로세스는 종료됐다. 이 제한을 피하려고 다른 창으로 포커스를 옮기는 동작은 하지 않았다.

따라서 현재 도구만으로는 IntelliJ·DataGrip의 모든 팝업을 직접 관찰했다고 판정할 수 없다. 이 실험은 **자체 시험 앱에서 CLI로 상태를 전환하고 Craft로 UI 트리를 기록하며, 별도 CLI로 모달 픽셀을 캡처할 수 있음**을 입증했다. JetBrains 내부 입력·팝업 관찰 가능성은 아직 입증하지 못했다. 요구사항 문서에서는 설치본 화면 관찰과 공식 설명서 기반 추론을 계속 구분한다.
