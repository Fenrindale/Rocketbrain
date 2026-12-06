# Project Space 설치본 입력 검사 준비

`test/project-preview-installed.cjs`는 격리 설치된 Rocketbrain에서 Project 트리의 `Space` 미리보기 입력을 재현하기 위해 준비한 검사 도구다. 이 기록을 작성할 때 Windows 잠금 해제 연락이 없어 **실행하지 않았다**. 기존 소스 합성 시험 결과나 도구 작성만으로 원본 IntelliJ와의 화면 수락을 올리지 않는다.

잠금 해제 연락을 받은 뒤 별도 QA 디렉터리에서 다음처럼 실행한다.

```powershell
New-Item -ItemType Directory -Force 'D:\Workspace\Rocketbrain-source-070\research\captures\qa-077' | Out-Null
$env:RB_PROJECT_PREVIEW_QA='1'
node test/project-preview-installed.cjs 'D:\Rocketbrain-CodeOSS\qa-install-0720-candidate\Rocketbrain.exe' 'D:\Workspace\Rocketbrain-source-070\research\captures\qa-077' '0.72.0'
Remove-Item Env:RB_PROJECT_PREVIEW_QA
```

도구는 `.rocketbrain-isolated` 표식과 설치본 버전을 확인하고, 무작위 이름의 새 프로필·확장 저장소·합성 Maven 프로젝트를 `research/captures` 아래에 만든다. 연결된 계정·DB 자격 증명은 하위 프로세스 환경에 전달하지 않는다. `PreviewProbe.java` 행을 클릭한 뒤 실제 `Space` 키를 누르고 팝업 내용·위치·편집기 탭 부재를 기록한다. 이어 `Esc`, 바깥 클릭, `Open in Editor`를 각각 입력해 닫힘과 실제 파일 탭 열림을 확인한다. 캡처·기하 정보·실패 기록은 Git 제외 대상인 같은 증거 폴더에만 남긴다. 새로 만든 Rocketbrain 프로세스의 실행 경로·PID·시작 시각도 OS 창 검사로 제한한다.

이 검사는 Rocketbrain 설치본 입력만 확인한다. 원본 IntelliJ의 같은 파일·같은 키·같은 View 옵션과 팝업 위치·초점·닫기 동작은 Craft Anything CLI로 따로 관찰하고 동일 조건으로 대조해야 한다. 화면 `P0-SCREEN-001`의 수락 수치는 그 대조 전에는 **0/7**이다.
