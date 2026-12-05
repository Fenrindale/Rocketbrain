# GitHub Enterprise Clone → Java 인식 소스 감사 (0.134)

기준 소스는 `af7c9687`이다. [단계별 수락 계약](enterprise-clone-import-acceptance-132.json)의 `IMP-017`~`IMP-024`를 Clone 화면, 계정·복제 명령, Java 가져오기 반환값에 다시 대조했다. 원본 IntelliJ 코드·리소스와 `D:\Workspace\SAST\env.txt` 내용은 읽지 않았다. Windows 잠금 해제 완료 통지가 없어 원본 및 Rocketbrain 설치본에 입력하지 않았다.

| 단계 | 이번 소스 판정 |
| --- | --- |
| 진입·Enterprise 인증·저장소 선택 | Home/File/Git/VCS의 Clone 진입, 계정 토큰·기존 GitHub CLI·Git 인증/SSH, 목록 검색과 직접 URL 경로가 연결돼 있다. 실제 사용자 인증 실패의 첫 단계는 확인되지 않았다. |
| 복제·열기 | Clone은 성공한 대상의 `.git`을 확인한 뒤 신뢰·창 선택과 `rocketbrain.java.openProject`로 연결된다. 새 창의 Java 가져오기는 대기 상태로 이어지며 `opening`만으로 완료를 주장하지 않는다. |
| Java 소스 인식 | 빌드 파일이 없는 Java 소스의 JDT 인식 결과 `observed-sources`와 기존 상위 프로젝트의 소스 루트 인식 결과 `observed-in-parent`는 Clone 명령까지 전달되지만 화면의 성공 분기에서 빠져 있었다. |

## 재현한 끊김과 수정

이미 열린 작업공간 안에 Clone 대상이 포함되어 새 창 전환 없이 Java 소스를 인식하면, Java 가져오기는 위 두 상태 중 하나를 반환한다. Clone 화면은 이를 실패로 처리해 신뢰 선택 단계에 남았다. `observed-sources`를 반환하는 합성 화면 시험이 수정 전 실패했다.

Clone 화면은 두 상태를 각각 고정 문구로 안내하고 후속 창을 닫는다. 상위 프로젝트에 속한 소스는 별도 프로젝트를 가져왔다고 표시하지 않는다. Java가 소스를 찾지 못한 `not-discovered`는 Java Projects/출력 확인과 재시도를 안내하며 후속 창을 유지한다. 소스 경로·임의 오류 문구·자격 값은 안내에 포함하지 않는다.

`test/git-clone-vscode.test.js`는 두 JDT 인식 상태가 경로 외 임의 필드를 Clone 화면에 전달하지 않는 계약을 확인한다. `test/desktop-workbench.test.js`는 Clone→Trust 뒤 두 상태에서 창이 닫히고 서로 다른 안내가 나오는 것을 확인한다.

일회용 로컬 Git 저장소를 실제로 복제한 `test/fresh-clone-java-import-local.test.js`는 Maven 새 창 재개와 빌드 파일 없는 Java 소스의 기존 작업공간 인식을 각각 확인했다. 이번 점검에서 Clone 명령 시험 **42/42**, 집중 화면 시험 **3/3**, 로컬 Git 연결 시험 **2/2**, 확장 빌드와 `git diff --check`가 통과했다. 이 시험의 JDT 프로젝트 응답은 모의 값이다.

## 판정 경계

이 변경은 **소스와 합성 화면의 반환 상태 끊김**을 고친 것이다. 실제 Enterprise 서버에서 사용자가 겪은 인증·복제·빌드 모델 실패 원인, 원본 IntelliJ와 Rocketbrain 설치본의 동일 입력 결과, 전체 Gradle/Maven 모델·의존성·Ctrl+클릭은 아직 확인되지 않았다. 따라서 `IDEA-WF-VCS-CLONE-001`, `P0-SCREEN-029`, `IMP-017`~`IMP-024`의 설치본 수락 상태는 올리지 않는다.
