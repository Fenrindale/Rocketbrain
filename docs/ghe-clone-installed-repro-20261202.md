# GitHub Enterprise 프로젝트 가져오기 설치본 조사 (2026-12-02)

## 판정

**사용자가 보고한 실패는 이번 조사에서 재현하지 못했다.** 검사 시 Windows 전경은 `LockApp` 잠금 화면이었고 실행 중인 Rocketbrain 창은 없었다. 사용자 세션의 전경을 바꾸지 않기 위해 이번 조사에서는 설치본을 시작하거나 UI 입력을 보내지 않았다. 앞선 [격리 설치본 UI 기준선](desktop-ui-parity-baseline-20261202.md)에서는 Home `Clone`을 눌러 상단 Quick Pick이 열리고 합성 URL에 `Clone from URL` 후보가 나오는 것까지 직접 확인했다. **실제 Enter·GitHub Enterprise 인증·네트워크 오류·복제 완료 후 프로젝트 가져오기는 미관찰**이다. 오류 원인을 인증 실패나 확장 부재로 단정할 근거도 없다.

## 이번에 직접 확인한 것

| 대상 | 확인 결과 | 근거의 한계 |
| --- | --- | --- |
| 격리 설치본 | `D:\Workspace\Rocketbrain-Desktop-0281-final3\installed-isolated\Rocketbrain.exe`가 있으며 설치 구성은 Desktop `0.28.1`, 내장 확장 `0.182.1`이다. | 실행·버튼 클릭 결과가 아니다. |
| Home Clone 연결 | 저장소의 `desktop/workbench/rocketbrainTitlebar.ts`에서 Home의 `Clone` 버튼은 `git.clone` 명령을 호출한다. 설치본 workbench 번들에도 해당 연결이 있다. 앞선 격리 설치본 클릭에서는 상단 Quick Pick이 열렸다. | URL 후보 선택 이후 명령 실행·복제 성공 여부는 확인하지 못했다. |
| 내장 Git | 격리 설치본에 `git`, `git-base`, `github`, `github-authentication` 확장 폴더가 있다. 내장 `git` 확장 매니페스트는 `git.clone` 명령을 기여한다. | 계정 연결·확장 활성화·인증 성공을 뜻하지 않는다. |
| 로컬 Git 도구 | 시스템 Git은 2.45.1이며 시스템 범위 `credential.helper`는 `manager`이다. 전역 범위에는 별도 helper 값이 없었다. | GitHub CLI의 기존 인증이 Rocketbrain의 Clone 경로에서 재사용되는지는 미검증이다. |
| 준비된 시험 프로젝트 | 공개 저장소 밖 D 드라이브 시험 경로에 기존 작업 사본이 있다. | 이 경로는 이번 조사에서 열거나 수정하지 않았고 Clone 대상으로 사용하지 않았다. 기존 작업 사본 열기 검증은 [별도 기준선](ghe-large-project-baseline-20261202.md)이다. |
| Craft Anything | CLI 0.6.1의 `native-window-capture`, `runtime-ui-read`, `runtime-ui-walkthrough-record` 사용 가능 범위를 확인했다. | 잠금 화면 상태에서 대상 창 입력이나 캡처를 시도하지 않았다. |

## 원본 IntelliJ와 대조

기존 격리 IntelliJ IDEA 2026.3 화면 기록에서 Home의 `Clone Repository` 진입점과 Clone 대화창을 직접 보았다. 대화창의 `Repository URL` 화면에는 버전 관리 종류, URL, 대상 폴더, shallow clone 선택, Clone·Cancel 버튼이 있다. 좌측에는 GitHub, GitHub Enterprise, GitLab 계정 항목이 따로 있다. `GitHub Enterprise` 화면에는 Server, Token, Generate, Log In 입력 경로와 토큰 범위 안내가 보인다. 해당 화면 파일은 공개 저장소 밖 `D:\Workspace\Rocketbrain-GHE-Reference-20261202\repo-url-tab-correct.png`, `clone-ghe-tab.png`에 있다. **원본에서도 실제 인증·복제·프로젝트 열기 결과는 이 화면 기록으로 검증하지 않았다.**

Rocketbrain의 Home `Clone`은 Code OSS의 범용 `git.clone` 명령에 연결되어 있고, 앞선 설치본 클릭에서 원본의 중앙 대화창 대신 상단 Quick Pick이 열렸다. 원본에서 관찰한 GitHub Enterprise 전용 계정 화면은 이 첫 팝업에 없었다. 후보 선택 뒤의 인증과 복제 후 모델 선택·동기화는 아직 대조하지 못했다.

## 단계별 재현 상태

| 단계 | Rocketbrain 0.28.1 설치본 상태 |
| --- | --- |
| 빈 Home 표시와 Clone 버튼 클릭 | 앞선 격리 설치본에서 클릭·상단 Quick Pick 표시 확인; 이번 잠금 화면 조사에서는 재실행하지 않음 |
| 저장소 URL 및 Enterprise 서버·계정 선택 | 합성 URL 입력과 `Clone from URL` 후보까지만 앞서 관찰; 실제 Enterprise 계정 선택·제출은 미관찰 |
| 인증 창·취소·실패 메시지 | 미관찰 |
| 별도 D: 대상 경로 선택과 복제 진행 | 미관찰; 새 복제 시도 0건 |
| 복제 후 Open 및 현재/새 창 선택 | 미관찰 |
| Trust 선택과 Gradle/JDT 프로젝트 가져오기 | 이번 Clone 경로에서는 미관찰 |
| 원본 IntelliJ의 실제 복제·열기 | 기존 화면 기록의 대화창까지만 관찰 |

## 잠금 해제 후 필요한 설치본 검사

격리 프로필에서 Rocketbrain Home을 열고 대상 PID·실행 경로·창 제목·전경 PID가 모두 일치할 때만 CLI 입력을 보낸다. `Clone`을 눌러 URL/서버 계정 화면과 오류·취소 상태를 기록한다. 인증은 기존 자격 증명 도우미의 동작을 실제 화면으로 확인하고 토큰·원격 주소·원시 로그를 공개 자료에 싣지 않는다. 복제 시험이 필요하면 기존 작업 사본과 분리한 D: 대상 경로를 사용한다. 복제 성공 뒤 Open, 창 선택, Trust, Gradle/JDT 동기화, 프로젝트 트리까지 확인해야 사용자의 “프로젝트 가져오기” 실패를 재현 또는 해소했다고 판정할 수 있다.

이번에는 공개 저장소의 다른 파일, 기존 GitHub Enterprise 작업 사본, 인증 설정을 변경하지 않았다.
