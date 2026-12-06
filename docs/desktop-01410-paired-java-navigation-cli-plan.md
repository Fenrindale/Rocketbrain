# 0.141 Java Ctrl+클릭 동일 입력 관찰 준비

2026-12-06. 사용자의 **모든 Java Ctrl+클릭이 무반응**이라는 신고를 먼저 재현하기 위한 작업 순서다. 이 문서는 잠금 해제 통지 전의 파일·CLI 도움말 확인 결과와 **이후 실행할 명령**을 구별한다. 이 회차에서 IntelliJ IDEA, DataGrip, Rocketbrain 창에 보낸 입력과 새 캡처는 **0건**이다.

## 입력 전 확인된 대상

| 대상 | 정확한 실행 파일 | 확인 |
| --- | --- | --- |
| 원본 IntelliJ IDEA 2026.3 | `C:\Program Files\JetBrains\IntelliJ IDEA 2026.3\bin\idea64.exe` | 파일 존재만 확인 |
| 원본 DataGrip 2026.3 | `C:\Program Files\JetBrains\DataGrip 2026.3\bin\datagrip64.exe` | 파일 존재만 확인; 이번 첫 관문에서는 사용하지 않음 |
| Rocketbrain 격리 후보 | `D:\Rocketbrain-CodeOSS\qa-install-01410-source\Rocketbrain.exe` | 설치된 `product.json`의 Desktop `0.141.0`, 내장 확장 `0.291.0` 확인 |
| Craft Anything CLI | `C:\Program Files\Craft Anything\craft-anything-cli.exe` | `--version` → `0.6.1`; `runtime-ui-read --help`만 확인 |

시험 입력은 저장소의 `test/fixtures/java/maven`을 제품별로 복사한다. 이 공개 Maven 표본은 6파일이고 `App.java`의 `greeter.greet("Rocketbrain")` 호출을 누른다. 현재 표본 `App.java` SHA-256은 `CD4EFA6EBCBF87D0307D8ABD36ECFB877549068A89E1073F7F73DAFF3843794B`다. `research/captures/paired`는 Git 게시 대상에서 제외된다. 각 제품의 프로젝트 사본은 처음에 같은 바이트여야 한다.

```powershell
$repo = 'D:\Workspace\Rocketbrain-source-139-integrate'
Set-Location -LiteralPath $repo
$source = Join-Path $repo 'test\fixtures\java\maven'
$private = Join-Path $repo 'research\captures\paired'
$fixture = Join-Path $private 'java-navigation-01410'
if (Test-Path -LiteralPath $fixture) { throw 'Use a fresh fixture name for this run.' }
$files = @(Get-ChildItem -LiteralPath $source -Recurse -File)
if ($files.Count -ne 6) { throw 'The public fixture has unexpected extra files.' }
New-Item -ItemType Directory -Path $fixture -Force | Out-Null
Copy-Item -LiteralPath $source -Destination (Join-Path $fixture 'idea-project') -Recurse
Copy-Item -LiteralPath $source -Destination (Join-Path $fixture 'rocketbrain-project') -Recurse
$app = Join-Path $fixture 'idea-project\src\main\java\dev\rocketbrain\App.java'
if ((Get-FileHash -LiteralPath $app -Algorithm SHA256).Hash -ne 'CD4EFA6EBCBF87D0307D8ABD36ECFB877549068A89E1073F7F73DAFF3843794B') { throw 'App.java changed.' }
$left = @(Get-ChildItem -LiteralPath (Join-Path $fixture 'idea-project') -Recurse -File | ForEach-Object { [pscustomobject]@{ relative=[IO.Path]::GetRelativePath((Join-Path $fixture 'idea-project'), $_.FullName); hash=(Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash } })
$right = @(Get-ChildItem -LiteralPath (Join-Path $fixture 'rocketbrain-project') -Recurse -File | ForEach-Object { [pscustomobject]@{ relative=[IO.Path]::GetRelativePath((Join-Path $fixture 'rocketbrain-project'), $_.FullName); hash=(Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash } })
if ((Compare-Object $left $right -Property relative,hash).Count) { throw 'Product fixture bytes differ.' }
```

## 잠금 해제 **완료 통지 후** 실행 순서

1. 각 앱을 격리 프로필로 열고 위의 제품별 `App.java`에서 같은 `greet` 호출을 보이게 한다. 표본의 Maven Java release가 25이므로 같은 JDK 25를 선택하고 분석 완료를 기다린다. 화면 해상도, 앱 창의 왼쪽 위 위치·크기, 편집기 확대율, 선택 위치, Java 분석 완료 상태를 기록한다. 등록 사용자 Rocketbrain 창을 재현할 때는 격리 후보와 **실행 파일 경로·프로필·버전**을 별도 기록한다. 사용자 프로젝트·Enterprise 화면과 비밀값은 촬영하지 않는다.
2. **원본 IntelliJ 먼저** `P0-SCREEN-046`의 링크/팝업과 선언 결과를 관찰한다. 다음 두 동작을 각각 새 요청·새 출력 폴더에 보관한다. 같은 화면 좌표의 `greet` 호출에서 `controlHover` 후 `click`을 실행한다. 두 제품의 절대 클릭 좌표가 달라야 한다면 위치 동등성에 실패한 것이다. 원본 좌표로 누른 Rocketbrain 결과를 기록하고, 제품별 좌표로 진단한 별도 시도는 **동일 입력 쌍 수락**에 넣지 않는다.

| 실행 ID | 원장 | 요청의 `gate`·`action.kind` | 판정할 것 |
| --- | --- | --- | --- |
| `J141-HOVER-IDEA`, `J141-HOVER-RB` | `P0-SCREEN-046` | `dialogOrPopup`, `controlHover`, `modifiers:["Control"]`, `hoverMillis:700` | 밑줄, 포인터, 선언 미리보기, 팝업 좌표와 포커스 |
| `J141-CLICK-IDEA`, `J141-CLICK-RB` | `P0-SCREEN-046` | `successOutcome`, `click`, `modifiers:["Control"]`, `requireHover:true` | `Greeter.java` 선언 파일·행, 탭·캐럿, 이동 없음의 표시와 경과시간 |

3. 입력 직전마다 아래 창 목록을 새로 읽는다. **정확히 하나**의 대상 창이 `foreground=true`이고 실행 파일, PID, 정확한 프로세스 시작 시각, HWND, 제목, 클래스, 창 사각형이 일치할 때만 진행한다. 창 목록의 `notBeforeUtc`는 10분 이내여야 한다. [요청 JSON 형식](clean-room-cli-paired-observation.md#한-동작의-기록)에 그 값을 그대로 넣고 `fixtureId`는 `java-navigation-01410`, `recordPath`는 `docs/java-navigation-paired-review-01410.md`로 둔다. 제품별 `fixturePath`는 위 `idea-project` 또는 `rocketbrain-project`, `outputDirectory`는 해당 실행 ID의 **아직 없는** 폴더다. `version`은 원본 `IntelliJ IDEA 2026.3` 또는 후보 `Rocketbrain Desktop 0.141.0`, `mode`는 `java`로 둔다. 두 제품의 같은 동작은 `action.intent` 문장도 같게 적고 `expectedWindowRect`의 위치·크기와 `screenX`·`screenY`를 대조한다.

```powershell
pwsh -NoProfile -File scripts/list-exact-app-windows.ps1 -Product idea -ExpectedProcessPath 'C:\Program Files\JetBrains\IntelliJ IDEA 2026.3\bin\idea64.exe'
pwsh -NoProfile -File scripts/list-exact-app-windows.ps1 -Product rocketbrain -ExpectedProcessPath 'D:\Rocketbrain-CodeOSS\qa-install-01410-source\Rocketbrain.exe'
```

4. 요청마다 정적 검사를 먼저 수행한다. 이 두 명령은 앱에 입력하거나 캡처하지 않는다. 요청의 실제 HWND·좌표를 확인한 다음에만 `Before → 입력 → After`를 순서대로 실행한다. `controlHover`는 watchdog이 8초 안에 Control을 해제했는지, `click`은 포인터가 동일 좌표에 있었는지 결과 기록에서 확인한다. 대상 창이 바뀌거나 키 해제가 불완전하면 해당 실행은 `unknown`으로 남긴다.

```powershell
$request = '.\research\captures\paired\J141-HOVER-IDEA-request.json' # 제품·동작마다 다른 파일
pwsh -NoProfile -File scripts/capture-exact-observation-state.ps1 -RequestPath $request -Phase Before -ValidateOnly
pwsh -NoProfile -File scripts/invoke-exact-window-input.ps1 -RequestPath $request -ValidateOnly
pwsh -NoProfile -File scripts/capture-exact-observation-state.ps1 -RequestPath $request -Phase Before
pwsh -NoProfile -File scripts/invoke-exact-window-input.ps1 -RequestPath $request -AllowInput
pwsh -NoProfile -File scripts/capture-exact-observation-state.ps1 -RequestPath $request -Phase After
```

`capture-exact-observation-state.ps1`은 지정 PID/HWND에 Craft CLI의 `--clean-room runtime-ui-read`를 호출하고 주 창 PNG를 저장한다. `controlHover` 중의 PNG·UIA도 별도로 기록한다. IntelliJ Swing의 편집기 내부는 UIA에 없을 수 있으므로 PNG와 실제 탭·캐럿을 직접 판정한다. 원본 앱의 내부 코드·자산은 읽지 않는다.

5. 두 제품의 각 동작이 끝나면 같은 실행 ID 쌍을 결합한다. 두 기록의 `fixtureId`, 화면 크기, 입력 의도, **절대 좌표**가 같아야 한다. 결합 결과는 언제나 `unreviewed`이므로 성공 수를 자동으로 올리지 않는다. 사람의 검토 문서에서 원본과 후보의 시작 화면, 링크·팝업, 클릭 위치, 대상 선언과 실패 표시를 따로 적은 뒤 `docs/requirements-observations-20261202.json`에 근거를 기록한다. 현재 `P0-SCREEN-046` 쌍 수락은 **0/7**이다.

```powershell
node scripts/pair-installed-observations.mjs '.\research\captures\paired\J141-HOVER-IDEA\observation.json' '.\research\captures\paired\J141-HOVER-RB\observation.json' '.\research\captures\paired\J141-HOVER-pair.json' docs/java-navigation-paired-review-01410.md
node scripts/pair-installed-observations.mjs '.\research\captures\paired\J141-CLICK-IDEA\observation.json' '.\research\captures\paired\J141-CLICK-RB\observation.json' '.\research\captures\paired\J141-CLICK-pair.json' docs/java-navigation-paired-review-01410.md
```

6. Rocketbrain에서 클릭 전·후 같은 실행 세션의 정의 단계 로그를 [비밀 없는 추출기](java-ctrl-click-source-diagnosis-136.md#잠금-해제-통지-뒤-같은-창에서-확인할-순서)로 비교한다. `Ctrl+B`와 `Ctrl+Alt+Left`는 호출 위치를 재설정한 뒤 **별도 요청**에서 누른다. 클릭은 실패하나 Ctrl+B가 이동하면 제스처·Code OSS의 활성 조건을, 둘 다 정의가 0이면 Java 제공자·JDT 모델을 우선 조사한다. 로그에 단계가 없다는 사실만으로 어느 경로가 끊겼는지 단정하지 않는다.

DataGrip은 첫 Java 쌍의 절차·좌표·관문 기록을 검토한 다음 독립 프로젝트/프로필로 진행한다. 이미 준비된 `P0-SCREEN-032` 첫 실행 관문은 별도이며, 실제 DataGrip에서 생성한 **비밀 없는** `.idea/dataSources.xml` 프로젝트를 얻기 전에는 Rocketbrain XML 가져오기를 원본 동등성으로 판정하지 않는다.
