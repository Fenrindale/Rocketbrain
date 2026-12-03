# IntelliJ IDEA Home Open 직접 관찰 (2026-12-03)

설치된 IntelliJ IDEA 2026.3을 별도 설정·시스템·플러그인·로그 디렉터리로 실행했다. Craft Anything CLI 0.6.1의 `--clean-room` 창 캡처와 실행 중 UI 트리, 정확한 `idea64.exe` PID·HWND를 확인하는 입력 보조 도구만 사용했다. 대상은 이 작업 트리의 무시된 `research/captures/idea-import-direct-20261203`에 만든 합성 Maven·복수 모델·일반 소스 폴더다. JetBrains 코드·자산, 사용자 프로젝트, 계정과 원격 저장소는 읽거나 열지 않았다. 원시 증거는 공개 저장소에 올리지 않는다.

| 단계 | 직접 확인한 결과 | 원시 증거 |
| --- | --- | --- |
| Home | 왼쪽 `Projects and Files` 위에 `Open`, `New`, `Clone Repository`가 세로로 표시되고, 최근 프로젝트가 없는 상태였다. | `evidence/01-home-baseline/result.json`, Craft `ev_899a6f086b90dd10b4a63826c2dc30b75d92942143ae755bd33df0d6203794cf`, PNG SHA-256 `df490c0fdd60bc9428f71fc1e4ad9015094fab8fa91d3ba6e2869710fdad6b7d` |
| Home `Open` 입력 | 정확한 Home 창에서 `Open`을 클릭하자 Windows 기본 `Open File or Project` 파일 선택창이 열렸다. `파일 이름(N):`, `All files (*.*)`, `Select Folder`, `취소`가 표시되었다. 이전 관찰에서 미확인으로 남았던 Home 버튼 입력과 파일 선택창 전환을 확인했다. | `evidence/02-home-open-click/result.json`, Craft 전후 `ev_c29524405311a3a96aa61b86486ecbeab58fd6ef2ff952af4263c290fa59dae9` → `ev_f83dafde80ce3b64eb813bddaa3b3fb08410cf32238304206abcbf1f9c263263`, PNG SHA-256 `afc0e799cab6425eaec98fac31d4a45479a7060986fdba2a71aaac2d856c9017` |
| 합성 경로 입력 | 파일 선택창의 `파일 이름(N):`에 합성 `synthetic-pom`의 절대 경로가 표시된 것을 UI 트리에서 확인했다. | `evidence/05-home-type-synthetic-path/result.json`, Craft `ev_da75c152eba2358fa968c1871db2602e16bda2cfa6493fe216756634c441a739`, PNG SHA-256 `67f73157353a038ae07a39cb6fc87be42addeaa3d1d033d781fc75bfa9886724` |
| 첫 `Enter` | 파일 선택창이 닫히지 않고 `synthetic-pom` 폴더 안으로 이동했다. UI 트리 주소가 합성 폴더로 바뀌고 파일 이름 입력은 비워졌다. 따라서 이 입력만으로 프로젝트가 열린 것은 아니다. | `evidence/06-home-choose-synthetic/result.json`, Craft `ev_d733404226febc4dda4d709359543ff2b31cc5f8f28d70db6ff7522e96dc94d9`, PNG SHA-256 `a7c08e196a8e683c084067555b68503e0f2db3739c6b41ecaf4c896f16151ffb` |
| 폴더 선택 후속 입력 | 후속 입력 전 전경 창 PID가 0으로 바뀌어 보조 도구가 중단했다. 같은 시점에 `LockApp`·`LogonUI`가 실행 중이었다. `Select Folder`는 누르지 않았고 신뢰 창·모델 선택·동기화·재시작 동작도 이 세션에서는 확인하지 못했다. | `evidence/07-select-folder/before-ui.json`; 입력 오류 `IntelliJ IDEA is not foreground; no input sent (PID 0).` |

파일 선택창의 첫 좌표 클릭 두 번은 Windows DPI에 따른 클라이언트 좌표와 UI 트리 좌표의 차이로 범위 검사에서 중단했다. 해당 단계(`03-home-open-path`, `03b-home-open-path`)에는 입력을 보내지 않았다. 이후 파일 이름 단축키와 합성 경로 입력을 사용했고 UI 트리에서 정확한 값을 확인했다. 촬영 명령은 120초 뒤 원본 프로세스를 닫았다. 설정과 최근 프로젝트 관찰에는 격리 프로필을 사용했다.

다음 직접 관찰은 잠금 해제된 전경에서 `Select Folder`를 누른 뒤 신뢰 결정·취소·Safe Mode, 단일/복수 모델 선택, SDK·동기화·재시작 결과를 각기 별도 합성 폴더로 확인해야 한다. File > Open과 Project from Existing Sources 진입도 아직 직접 대조하지 않았다.
