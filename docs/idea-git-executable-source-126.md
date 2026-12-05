# Git 실행 파일 설정: 0.126 소스 대조

2026-12-06. [IntelliJ IDEA 2026.3 Git 설정](https://www.jetbrains.com/help/idea/2026.3/settings-version-control-git.html)은 `Settings > Version Control > Git`에 **Path to Git executable**, **Browse**, **Test**를 둔다. [Git 저장소 설정](https://www.jetbrains.com/help/idea/2026.3/set-up-a-git-repository.html)은 Clone 때 Git 탐지, WSL 프로젝트의 WSL Git 선택과 `\\wsl$` 실행 파일 경로를 설명한다. 원본 화면의 해당 입력은 Windows 잠금 해제 완료 통지를 기다리고 있어 이 문서는 공식 문서와 Rocketbrain 소스만 대조한다.

| 항목 | 0.125 소스 | 이번 구현 |
| --- | --- | --- |
| Git 설정 화면 | Version Control 아래 Directory Mappings와 GitHub만 있었다. | Java·Database 모드에 Git 하위 페이지와 경로 입력, 파일 Browse, Test를 추가했다. 변경은 Settings의 Apply/Cancel을 따른다. |
| Clone 실행 파일 | `runGitClone`은 PATH의 `git` 또는 내부 호출자의 옵션만 사용했다. | 확장 설정 `rocketbrain.git.executablePath`를 Clone에 전달한다. 빈 값은 PATH의 `git`을 쓴다. Test는 저장 전 입력값을 검사한다. |
| WSL 경로 | UNC 경로를 실행 파일로 넘기면 Windows에서 실행되지 않는다. | `\\wsl$\<distro>\...\git` 또는 `\\wsl.localhost\<distro>\...\git`을 `wsl.exe --distribution ... --exec ...`로 실행한다. Clone 대상이 같은 배포판의 UNC 폴더인지 확인하고 임시 폴더 인자를 Linux 경로로 바꾼다. WSL UNC 대상으로 Clone할 때는 해당 배포판의 `/usr/bin/git`을 선택한다. |

이번 변경은 Git 설정 전체의 동등성 완료를 뜻하지 않는다. 경로 선택은 현재 애플리케이션 단위이며 IntelliJ의 프로젝트별 설정 범위를 재현하지 않는다. 새 프로젝트의 Git 초기화와 Commit·Push·Fetch 등 기존 VCS 동작은 아직 이 설정을 모두 사용하지 않는다. Windows에 Git이 없고 일반 Windows 폴더를 대상으로 삼을 때 WSL 설치를 검색·제안하는 흐름도 없다. Git 설정의 staging, update, push, credential helper 등 다른 항목은 별도 요구사항이다. `\\wsl$` 실경로에서의 복제와 원본·설치본 동일 입력 대조는 미검증이다.

검증: Git 경로·WSL 명령 계획 5개, Clone 확장 및 코어 관련 59개, Settings Browse/Test/Apply 헤드리스 시험 1개가 통과했다. 확장 번들과 Titlebar TypeScript 변환도 통과했다. Craft Anything CLI 0.6.1의 실행 가능 상태만 확인했으며 원본 GUI 조작은 하지 않았다.
