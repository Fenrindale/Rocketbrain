# 설치본 화면·동작 쌍 관찰

이 절차는 IntelliJ IDEA/DataGrip 설치본과 Rocketbrain 설치본에 같은 시험 데이터와 입력을 적용하고 화면·팝업·결과를 사람이 비교하기 위한 것이다. 원본 코드·바이너리·리소스는 읽지 않는다. Craft Anything CLI 0.6.1의 Windows UI Automation 결과와 정확한 HWND의 PNG 캡처를 함께 남긴다.

## 현재 확인된 범위

- 창 목록 명령은 합성 경로에서 컴파일과 읽기 전용 필터가 통과했다.
- 입력 명령은 합성 요청의 문법·인터롭 컴파일, 오래된 대상과 창 밖 좌표 차단, `-AllowInput` 없는 경우의 입력 차단을 확인했다.
- Control 호버 watchdog은 합성 임대에서 제한 시간 도달·상태 파일 생성을 확인했다. 이 시험은 `-SelfTest`로 키 입력 없이 수행했다. 실제 Control 유지·화면 촬영·Craft 읽기 성공은 설치본에서 아직 확인하지 않았다.
- 캡처 명령은 합성 요청의 문법과 인터롭 컴파일만 확인했다. 실제 제품의 픽셀과 팝업 캡처는 아직 확인하지 않았다.
- 쌍 결합기는 합성 파일의 동일 fixture 결합, 바뀐 사진·불완전한 입력·다른 viewport 거부, `unreviewed` 출력만 확인했다.
- 2026-12-07 격리 IntelliJ IDEA 2026.3의 공개 Java 표본에서 프로젝트 트리 확장, 파일 열기, Project Structure·SDK 목록, `greet` 메서드 Ctrl 호버와 Ctrl+클릭 선언 이동을 실제 입력으로 관찰했다. [원본 관찰 기록](java-navigation-paired-review.md)을 참조한다. 프로젝트 JDK가 없는 상태에서도 로컬 선언 이동은 동작했다. 이후 Rocketbrain 0.152.7 격리 설치본의 재사용 프로필에서 Ctrl+B·Ctrl 호버·Ctrl+클릭 선언 이동을 확인했고, 0.152.8 격리 설치본의 새 프로필에서도 JDK 25와 JDT LS를 화면에서 설치한 뒤 Ctrl 호버·Ctrl+클릭으로 `Greeter.java` 4행에 도달했다. [설치본 관찰 기록](java-navigation-paired-review.md)에 입력 거부와 재시도도 남겼다. 원본·설치본 동일 조건 쌍 수락은 **0건**이다.

## 실행 조건

사용자가 Windows 잠금 해제를 알린 뒤 시작한다. 제품을 설정·캐시가 분리된 시험 프로필과 공개 시험 프로젝트로 시작한다. 공개 fixture 외의 탭·프로젝트와 알림을 닫고, 비밀값이 있는 화면은 캡처하지 않는다. 제품 버전, fixture ID, 화면 크기, 언어, 확대율, 선택된 파일·기호·DB 노드와 실행 전 상태를 맞춘다. 한 번에 대상 제품 하나만 켠다. 창 목록을 읽은 시각은 실행 시점에서 10분 이내여야 한다. 프로세스가 더 오래 실행 중이어도 PID·실행 파일 경로·정확한 시작 시각·창 식별값이 유지되면 기록할 수 있다.

캡처를 실행할 작업트리에서 `research/captures/paired` 폴더를 만든다. 하네스는 이 폴더 밖이나 심볼릭 링크·정션 아래에 화면·UIA 기록을 저장하지 않는다. 요청의 `fixturePath`도 이 폴더 안의 실재하는 공개 시험 프로젝트 복사본이어야 하고 `publicFixtureConfirmed`를 명시적으로 `true`로 둔다. 이 확인은 자동 비밀 탐지가 아니므로 화면에 개인/기업 정보가 없는지 사람이 먼저 봐야 한다. 현재 작업트리의 공개 Maven 표본은 `D:\Workspace\Rocketbrain-source-149-integrate\research\captures\paired\java-navigation-sample-152\idea-project` 및 `rocketbrain-project`다. 두 복사본은 상대 경로 6개와 각 파일 SHA-256이 모두 같고, `App.java`의 SHA-256은 `CD4EFA6EBCBF87D0307D8ABD36ECFB877549068A89E1073F7F73DAFF3843794B`다.

```powershell
New-Item -ItemType Directory -Force -Path .\research\captures\paired | Out-Null
```

원본 IntelliJ/DataGrip도 잠금 해제 완료 통지 후 각각 새 설정·캐시·플러그인·로그 경로로 시작한다. JetBrains의 [IDE 경로 설정 안내](https://support.jetbrains.com/hc/en-us/articles/40138822446610-How-to-change-IDE-default-directories-used-for-config-plugins-and-caches-storage)에 따라 제품별 `IDEA_PROPERTIES`/`DATAGRIP_PROPERTIES` 환경 변수가 가리키는 `idea.properties`에 네 경로를 지정한다. 기존 제품 프로세스가 있으면 새 창이 그 프로세스로 전달될 수 있으므로 시작하지 않고 먼저 확인한다. 공개 fixture 외 프로젝트는 인자로 전달하지 않는다.

```powershell
$obsRoot = 'D:\Workspace\Rocketbrain-source-149-integrate\research\captures\paired'
$targets = @{
  idea = @{ exe = 'C:\Program Files\JetBrains\IntelliJ IDEA 2026.3\bin\idea64.exe'; env = 'IDEA_PROPERTIES' }
  datagrip = @{ exe = 'C:\Program Files\JetBrains\DataGrip 2026.3\bin\datagrip64.exe'; env = 'DATAGRIP_PROPERTIES' }
}
function Start-IsolatedJetBrains([ValidateSet('idea','datagrip')][string]$product, [string]$fixture) {
  $target = $targets[$product]
  if (-not (Test-Path -LiteralPath $target.exe -PathType Leaf) -or
      -not (Test-Path -LiteralPath $fixture -PathType Container)) { throw 'Executable or public fixture missing.' }
  $exeName = [IO.Path]::GetFileName($target.exe)
  if (@(Get-CimInstance Win32_Process -Filter "Name = '$exeName'").Count) {
    throw 'An existing product process could receive the project; inspect before launch.'
  }
  $base = Join-Path $obsRoot ('profiles\' + $product + '-20263-' + (Get-Date -Format yyyyMMdd-HHmmssfff))
  if (Test-Path -LiteralPath $base) { throw 'Profile already exists.' }
  New-Item -ItemType Directory -Path $base -Force | Out-Null
  $props = foreach ($kind in @('config','system','plugins','log')) {
    $dir = Join-Path $base $kind
    New-Item -ItemType Directory -Path $dir | Out-Null
    'idea.' + $kind + '.path=' + $dir.Replace('\','/')
  }
  $propsFile = Join-Path $base 'idea.properties'
  [IO.File]::WriteAllLines($propsFile, [string[]]$props, [Text.UTF8Encoding]::new($false))
  $psi = [Diagnostics.ProcessStartInfo]::new($target.exe)
  $psi.UseShellExecute = $false
  $psi.WorkingDirectory = Split-Path -Parent $target.exe
  [void]$psi.Environment.Remove('IDEA_PROPERTIES')
  [void]$psi.Environment.Remove('DATAGRIP_PROPERTIES')
  $psi.Environment[$target.env] = $propsFile
  [void]$psi.ArgumentList.Add($fixture)
  $proc = [Diagnostics.Process]::Start($psi)
  [pscustomobject]@{ Product=$product; LauncherPid=$proc.Id; Profile=$base;
    LogPath=(Join-Path $base 'log'); Executable=$target.exe }
}
$ideaFixture = Join-Path $obsRoot 'java-navigation-sample-152\idea-project'
Start-IsolatedJetBrains idea $ideaFixture
```

DataGrip은 비밀 없는 빈 시험 프로젝트 폴더를 만들어 같은 함수에 `datagrip`과 그 폴더를 지정한다. 첫 실행 Import Settings 화면에서 기존 개인 설정을 가져오지 않고, 실제 프로세스 경로·PID·새 로그 폴더와 화면에 비밀이 없는지 확인한 뒤 캡처한다.

격리 Rocketbrain 0.148.0을 시험할 때는 잠금 해제 완료 통지 후 새 사용자 데이터와 확장 저장소를 명시한다. 아래 경로는 공개 표본 전용이며 기존 등록 설치본의 프로필을 재사용하지 않는다.

```powershell
$qaExe = 'D:\Rocketbrain-CodeOSS\qa-install-01480-source149\Rocketbrain.exe'
$qaUser = 'D:\Workspace\Rocketbrain-source-149-integrate\research\captures\paired\profiles\qa-01480-user'
$qaExt = 'D:\Workspace\Rocketbrain-source-149-integrate\research\captures\paired\profiles\qa-01480-extensions'
$fixture = 'D:\Workspace\Rocketbrain-source-149-integrate\research\captures\paired\java-navigation-sample-152\rocketbrain-project'
Start-Process -FilePath $qaExe -ArgumentList @('--user-data-dir', $qaUser, '--extensions-dir', $qaExt,
  '--new-window', $fixture) -WorkingDirectory (Split-Path -Parent $qaExe) -WindowStyle Normal -PassThru
```

실행 뒤 실제 PID의 `ExecutablePath`가 `$qaExe`와 같고 `CommandLine`에 `$qaUser`·`$qaExt`가 있는지 읽기 전용으로 확인한다. `list-exact-app-windows.ps1 -Product rocketbrain -ExpectedProcessPath $qaExe`의 PID/HWND도 같은 프로세스여야 한다. 설치본들은 같은 앱 mutex 이름을 사용하므로 명령줄 인수만으로 프로필 분리 성공을 추정하지 않는다.

대상 창을 전면에 둔 뒤 정확한 경로로 창 목록을 읽는다. 하네스는 창을 활성화하지 않는다.

```powershell
pwsh -NoProfile -File scripts/list-exact-app-windows.ps1 `
  -Product idea `
  -ExpectedProcessPath 'C:\Program Files\JetBrains\IntelliJ IDEA 2026.3\bin\idea64.exe'
```

`idea`, `datagrip`, `rocketbrain` 중 하나를 쓰고 실제 설치 경로를 지정한다. 반환된 정확한 `expectedProcessPath`, `expectedPid`, `expectedProcessStartUtc`, `expectedWindowHandle`, `expectedWindowTitle`, `expectedWindowClass`, `expectedWindowRect`, `notBeforeUtc`를 요청 JSON에 복사한다. 창이 없거나 여러 개이거나 `foreground=false`면 입력하지 않는다.

## 한 동작의 기록

원본과 Rocketbrain 각각 새로운 비공개 출력 폴더를 사용한다. 아래 PID·창·시각·경로 값은 형식 예시로, 매번 읽기 전용 창 목록의 실제 값으로 바꾼다. `outputDirectory`의 부모 폴더는 이미 있어야 한다. `recordPath`는 나중에 작성할 공개 검토 문서 경로다.

```json
{
  "schemaVersion": 1,
  "product": "idea",
  "channel": "referenceInstalled",
  "version": "IntelliJ IDEA 2026.3",
  "mode": "java",
  "fixtureId": "java-navigation-sample-152",
  "fixturePath": "D:\\Workspace\\Rocketbrain-source-149-integrate\\research\\captures\\paired\\java-navigation-sample-152\\idea-project",
  "publicFixtureConfirmed": true,
  "requirementId": "P0-SCREEN-046",
  "gate": "successOutcome",
  "recordPath": "docs/java-navigation-paired-review.md",
  "expectedProcessPath": "C:\\Program Files\\JetBrains\\IntelliJ IDEA 2026.3\\bin\\idea64.exe",
  "expectedPid": 12345,
  "expectedWindowHandle": 654321,
  "expectedWindowTitle": "Sample - IntelliJ IDEA",
  "expectedWindowClass": "SunAwtFrame",
  "expectedWindowRect": {"x": 100, "y": 100, "width": 1400, "height": 900},
  "notBeforeUtc": "2026-12-05T00:00:00.0000000Z",
  "expectedProcessStartUtc": "2026-12-05T00:00:00.0000000Z",
  "outputDirectory": "D:\\Workspace\\Rocketbrain-source-149-integrate\\research\\captures\\paired\\idea-nav-001",
  "action": {
    "kind": "click",
    "intent": "Go to declaration from Java method call",
    "screenX": 410,
    "screenY": 315,
    "modifiers": ["Control"],
    "requireHover": true,
    "priorHoverObservationPath": "D:\\Workspace\\Rocketbrain-source-149-integrate\\research\\captures\\paired\\idea-hover-001\\observation.json"
  }
}
```

`requirementId`와 `gate`는 요구사항 원장의 실제 항목을 쓴다. `keyChord`에는 `key`와 `modifiers`, `move`에는 좌표와 빈 `modifiers`, `click`에는 좌표와 수정키를 넣는다. 입력이 없는 상태 비교는 `kind: "none"`으로 캡처만 한다.

같은 요청 JSON을 세 명령에 쓴다. 입력 명령은 정확한 실행 파일 경로, 새 PID와 **정확한 생성 시각**, HWND 소유권, 창 제목·클래스·크기, 전면 창, 클릭 위치, 눌린 다른 키를 확인한 뒤 `SendInput`을 보낸다. `-AllowInput` 없이 실행하면 전송하지 않는다. 입력 스크립트가 비공개 출력 폴더에 `input.json`을 직접 만든다. 부분 전송이면 자신이 누른 키·마우스 버튼의 해제 이벤트를 시도하고 결과를 기록한다. 대상 전면 창이 바뀌거나 복구가 불완전하면 결과는 `unknown`이며 관문 수락에 쓰지 않는다. 이벤트 전송 기록만으로 앱 동작을 판정하지 않는다.

```powershell
pwsh -NoProfile -File scripts/capture-exact-observation-state.ps1 `
  -RequestPath .\idea-nav-request.json -Phase Before
pwsh -NoProfile -File scripts/invoke-exact-window-input.ps1 `
  -RequestPath .\idea-nav-request.json -AllowInput
pwsh -NoProfile -File scripts/capture-exact-observation-state.ps1 `
  -RequestPath .\idea-nav-request.json -Phase After
```

`Before`와 `After`는 주 창 PNG와 SHA-256, Craft `runtime-ui-read` JSON을 저장한다. 입력 전에는 요청의 정확한 제목·사각형을 요구한다. 입력 뒤에는 같은 실행 파일·시작 시각·PID·HWND·창 클래스·전경 소유권을 유지한 창에서 새 제목·사각형을 `afterWindow`에 기록하고 PNG/Craft 캡처 전후 상태도 다시 확인한다. 별도 모달 HWND가 예상되면 요청에 `"expectedDialog":{"title":"정확한 제목","class":"정확한 클래스"}`를 넣는다. `After`는 같은 PID의 그 창이 정확히 하나일 때만 `dialog.png`를 저장한다. Craft의 Windows UIA가 Swing 내부를 노출하지 않을 수 있으므로 PNG도 직접 검토해야 한다.

Ctrl을 누른 채 링크 밑줄·미리보기를 볼 때는 한 동작의 `action`을 아래처럼 둔다. `Before → invoke-exact-window-input.ps1 -AllowInput → After`는 같은 요청 파일을 사용한다. 입력 명령은 별도 watchdog이 준비된 뒤 Control down과 포인터 이동을 보내고 700ms 후 **보이는 대상 창 영역**을 `hover.png`로 촬영한다. Control을 유지한 상태에서 Craft `runtime-ui-read`도 실행한다. `finally`에서 Control key-up을 보내고 외부 watchdog은 10초 기한이 지나거나 입력 프로세스가 종료되면 키 해제를 시도한다. 대상 창이나 전면이 바뀌고, Craft가 3.5초를 넘기고, watchdog이 동작하거나 키 해제가 불완전하면 `input.json`을 `unknown`으로 기록하고 호버 PNG·UI 기록을 버린다. 실제 링크 UI의 성공은 캡처를 검토해 판정한다.

```json
"action": {
  "kind": "controlHover",
  "intent": "Inspect Java method declaration link",
  "screenX": 410,
  "screenY": 315,
  "modifiers": ["Control"],
  "hoverMillis": 700
}
```

Ctrl+클릭은 호버 관찰이 `After`까지 봉인된 뒤 **새 출력 폴더의 별도 요청**에서 `kind: "click"`, `modifiers: ["Control"]`, `requireHover: true`, `priorHoverObservationPath`를 사용한다. 마지막 필드에는 **같은 제품**의 직전 호버 폴더에 있는 `observation.json`의 절대 경로를 넣는다. 입력 명령은 같은 실행 파일·PID·HWND·창 제목·크기·프로젝트·좌표, 완료 후 2분 이내, Control 해제와 watchdog, Before·입력·PNG·Craft 파일의 해시를 확인하고 현재 커서가 지정 좌표에 있을 때만 클릭한다. 쌍 결합기도 참조한 호버 기록의 누락·변조·만료를 거부한다. Import·Settings는 메뉴 진입, 팝업, 선택, 취소, 성공·오류 결과를 각각 독립 동작으로 기록한다. 스크립트는 다음 버튼을 자동으로 누르지 않는다.

Ctrl을 계속 누른 상태로 호버한 뒤 클릭하는 실제 입력 흐름은 한 요청에서 `controlHoverClick`으로 기록한다. 좌표와 수정키는 위 `controlHover` 예시와 같게 두고 `kind`만 바꾼다. 이 동작은 500–1000ms 동안 Control 호버를 유지한 채 `hover.png`를 남기고, 동일 창·좌표·전경과 Control 상태를 다시 확인한 뒤 **Control을 해제하지 않고** 마우스 down/up을 보낸다. 이후 마우스와 Control을 해제한다. Craft UI 조회는 Control을 누르기 전 `Before`와 해제한 뒤 `After`에 실행한다. 조회가 늦어도 클릭과 10초 watchdog이 서로 충돌하지 않도록, 이 연속 동작에는 호버 중 Craft 트리를 요구하지 않는다. 독립 watchdog의 10초 기한까지 2초 미만이 남았으면 클릭하지 않는다. `input.json`의 `controlHeldThroughClick`, `clickTargetMatchedImmediatelyBefore`, `leftReleased`, `controlReleased`, `watchdogFired` 및 5개 입력 이벤트를 확인한 다음 `After`를 실행한다. 이 요청은 별도 `priorHoverObservationPath`를 사용하지 않는다.

## 쌍 비교와 원장

두 제품의 fixture, viewport, 모드, 요구사항 ID, 관문과 입력 의도가 같으면 결합한다.

```powershell
node scripts/pair-installed-observations.mjs `
  'D:\Workspace\Rocketbrain-source-149-integrate\research\captures\paired\idea-nav-001\observation.json' `
  'D:\Workspace\Rocketbrain-source-149-integrate\research\captures\paired\rocketbrain-nav-001\observation.json' `
  'D:\Workspace\Rocketbrain-source-149-integrate\research\captures\paired\nav-001-pair.json' `
  docs/java-navigation-paired-review.md
```

결합기는 사진·Craft JSON의 해시, 입력 전송 수, 두 기록의 조건을 확인한다. 출력은 언제나 `assessment: "unreviewed"`와 `pairedSameConditionsAccepted: false`다. 픽셀 유사성으로 자동 통과 처리하지 않는다. 사람이 시작 상태, 진입 위치, 팝업 구성·선택·취소, 성공/오류 결과와 실제 파일·DB 변경을 검토한다.

검토 문서를 작성한 뒤에만 `docs/requirements-observations-20261202.json`의 `referenceInstalled`, `rocketbrainInstalled`, `pairedSameConditions` 채널을 갱신한다. 각 항목의 `evidence.version`, `evidence.fixtureId`, `evidence.recordPath`를 채운다. 비공개 캡처 경로와 합성 시험은 완료 건수에 넣지 않는다.
