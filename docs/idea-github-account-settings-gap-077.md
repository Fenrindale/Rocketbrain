# IntelliJ GitHub 계정 설정 경로

2026-12-04 기준. [IntelliJ IDEA 2026.3 공식 계정 절차](https://www.jetbrains.com/help/idea/2026.3/set-up-a-github-account.html)는 `Ctrl+Alt+S → Version Control → GitHub → Add`에서 `Log In via GitHub`, `Log In with Token`, `Log In to GitHub Enterprise`를 제공한다. Enterprise 분기는 Server와 토큰·Generate·Add Account를 포함한다. 같은 서버의 여러 계정을 추가하고 현재 프로젝트의 기본 계정을 선택할 수 있다. [설정 페이지](https://www.jetbrains.com/help/idea/2026.3/settings-version-control-github.html)에는 Clone via SSH, PR 열람·읽지 않음 표시, 연결 시간 제한도 있다.

Rocketbrain은 `Ctrl+Alt+S`와 Clone 대화창 내부의 계정 추가를 연결했지만, 중앙 Settings 트리에는 `Version Control → Directory Mappings`만 있고 GitHub 계정 페이지가 없다. 기존 계정 저장은 공급자·서버당 한 계정으로 제한돼 같은 Enterprise 서버의 여러 사용자를 분리하지 못한다. CLI 임시 로그인은 Clone을 다시 열 때 저장 계정 목록에 나타나지 않는다. Enterprise Server에 호스트명만 입력해도 연결 백엔드는 HTTPS로 정규화하지만, Clone의 Generate 버튼은 `https://` 접두사가 없으면 비활성화된다.

| 단계 | 완료 판정 |
| --- | --- |
| Settings 진입 | `Ctrl+Alt+S`와 메뉴에서 `Version Control → GitHub` 페이지를 열고 검색으로 다시 찾는다. |
| 계정 추가 | Add의 세 분기, Enterprise Server·Token·Generate, Add Account·Cancel과 인증 오류의 초점·상태를 확인한다. |
| 보안·저장 | 취소·실패 시 계정과 SecretStorage가 바뀌지 않고, 성공 시 토큰을 화면·로그·공개 파일에 남기지 않는다. |
| 계정 재사용 | Settings 재열기와 Clone에서 동일 계정이 보이고, 같은 서버의 여러 계정과 프로젝트 기본 계정이 재시작 뒤 유지된다. |
| 후속 설정 | SSH 복제, PR 표시, 연결 시간 제한, 만료 토큰 교체를 각 작업 결과로 검증한다. |

원본의 실제 팝업 배치·포커스·취소 결과와 Rocketbrain 설치본은 아직 같은 입력으로 대조하지 않았다. 잠금 해제 후 Craft Anything CLI의 클린룸 관찰과 설치본 입력 검증이 필요하다. 이 기록만으로 가져오기 화면 `P0-SCREEN-029`를 완료로 올리지 않는다.
