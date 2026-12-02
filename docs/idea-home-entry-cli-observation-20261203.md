# IntelliJ IDEA Home 진입 화면 관찰 (2026-12-03)

IntelliJ IDEA 2026.3을 합성 파일만 있는 격리 설정 프로필로 실행하고 Craft Anything CLI 0.6.1 `--clean-room --allow-run native-window-capture`로 촬영했다. 관찰에는 사용자 프로젝트, 계정, 원격 저장소, JetBrains 내부 코드·자산을 사용하지 않았다. 원본 UI의 입력 결과와 입력 실패를 분리해 기록한다.

| 단계 | 직접 확인한 화면·입력 결과 | 증거 |
| --- | --- | --- |
| 빈 프로필 첫 실행 | `Import Settings` 창에 JetBrains IDEs, Visual Studio Code, `Skip Import`, `Other Options`가 나타났다. 이 단계에서 버튼을 누르지 않았다. | Craft `ev_22ebb7a25885b971a50d11dc9a3c6cbe24ee1efd27a6696d05cc1ccdf80106af`; `research/captures/idea-home-workflows-20261203/captures/home-open/baseline.png`; SHA-256 `59acf803644456f9f55ee4797d73f964faf04ed8f33d53cca866208feddbcb8d` |
| 같은 프로필 다음 실행 | 별도의 성공한 입력 없이 `IntelliJ IDEA Home`이 열렸다. 왼쪽 `Projects and Files` 영역 상단에는 `Open`, 펼침 화살표가 있는 `New`, `Clone Repository`가 세로로 놓였다. 그 아래 검색창과 `No recent projects`가 있었다. 가운데에는 `New Markdown File`, `Open File`, `Open Terminal` 빠른 동작이 있었다. 왼쪽에는 좁은 아이콘 레일, 하단에는 Plugins와 Theme 선택이 보였다. | Craft `ev_8db00ce1a2b3b17c6855fbd1b302ccf7b6ab23cc733eaebe0e7f0098b1e0cd35`; `research/captures/idea-home-workflows-20261203/captures/home-open/import-tab1.png`; SHA-256 `e8b7bbd789f9264517ebda50ae38a5a30c21b7f3377e6e06aaf7add3121d2412` |
| Home의 `Tab` | 새로 실행된 정확한 `idea64.exe` 경로·PID·창 제목·HWND를 확인하고 `Tab` 키 메시지를 게시했다. 캡처는 입력 전 Home과 같았다. 초점 이동이나 동작은 확인되지 않았다. | 입력 `captures/home-open/home-tab1-input.json`; Craft `ev_372793e7aa3ecc8d1de28b7c112e4fde904514bfeea3eb6647cbc16ecdceefce`; PNG SHA-256 `e8b7bbd789f9264517ebda50ae38a5a30c21b7f3377e6e06aaf7add3121d2412` |
| Home의 `Open` 위치로 창 메시지 클릭 | 동일한 정확 대상의 클라이언트 좌표 `(240,108)`에 마우스 메시지를 게시했지만 화면은 Home 그대로였다. 파일 선택창이 열렸다고 판단할 수 없다. | 입력 `captures/home-open/home-open-click-input.json`; Craft `ev_0650835e55c1b1cd2df19187a4c021cc7158f9106a25e96e95a8242eef9cfb7d`; 동일 PNG SHA-256 |
| 전경 입력 시도 | 격리된 창을 전경으로 전환하려 했지만 전경 소유 PID가 목표 PID와 달라, 클릭 **전** 보조 도구가 중단했다. 원본에는 이 단계의 입력이 없었다. | `captures/home-open/home-open-foreground-input-error.txt`; Craft `ev_4d0e40b34c6dffd4f68a5f655dbef4359a9b0193ca586ebada9ca6370bf957a1` |

첫 실행 `Import Settings`에서 `Skip Import`가 선택된 것은 관찰하지 않았다. 같은 프로필의 다음 실행에서 Home이 열린 이유도 확인하지 못했다. Home의 `Open` 파일 선택, 빌드 모델 선택, `Project from Existing Sources`, `New Project` 마법사, `Clone Repository`와 GitHub Enterprise 계정 화면은 **미관찰**이다. 명령줄로 합성 폴더를 연 별도 기록(`idea-import-model-choice-observation-20261203.md`)을 Home 버튼의 입력·결과로 대체하지 않는다.

Windows UI Automation 트리는 Home 내부 버튼을 노출하지 않았고, 사용한 창 메시지는 Home의 동작을 발생시키지 않았다. 후속 원본 입력에는 자체 시험 창에서 검증된 별도 입력 방법이 필요하다.

자가 소유 WinForms 시험 창으로 전경 클릭 보조 도구를 별도 검증했으나 창 제목과 PID를 찾은 뒤에도 `SetForegroundWindow=False`, `AttachThreadInput=False`였고 전경 소유 PID가 달랐다. 보조 도구가 클릭 전에 중단했으며 버튼 동작 파일은 생성되지 않았다. 원본 앱에는 후속 입력을 보내지 않았다. 원시 CLI 출력은 `research/captures/idea-home-workflows-20261203/self-test-final-output.txt`에 있다.
