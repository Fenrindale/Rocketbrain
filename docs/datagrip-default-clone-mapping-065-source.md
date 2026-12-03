# DataGrip default 프로젝트의 Clone·Attach·Git 매핑 소스

2026-12-04. DataGrip 모드에서 Clone 후 **Don't Open**을 선택하고 빈 `default` 프로젝트의 Files에 디렉터리를 첨부했을 때, Directory Mappings 목록이 작업공간 폴더만 읽어 첨부 경로를 빠뜨리던 소스 공백을 수정했다. 이제 `default` 프로젝트의 저장된 첨부 목록도 표시하고, 사용자가 명시적으로 **Add**를 선택한 Git 루트만 별도의 기본 프로젝트 매핑으로 저장한다. 첨부하기 전의 Clone은 매핑하지 않는다.

Git 확장은 선택한 정확한 루트를 확인한다. 앱을 다시 열면 저장된 매핑의 첨부 루트만 Git 확장에서 다시 열며, `.git`이 사라진 경로는 활성 Git으로 표시하지 않는다. 첨부를 분리하면 해당 Git 승인을 지워, 같은 경로를 다시 붙여도 Add를 새로 눌러야 한다. 승인 저장에 실패하면 분리를 중단한다. 활성화·목록 읽기·저장을 기다리는 사이 프로젝트 모드·신뢰·첨부 상태가 달라지면 매핑을 중단하거나 오래된 결과를 거부한다. Directory Mappings의 Add 버튼은 첨부 경로가 없으면 비활성화한다. 기존 폴더 기반 DataGrip 프로젝트의 매핑 저장소와 Java 모드에는 변경이 없다.

`test/datagrip-projects-vscode.test.js` 21건, `test/datagrip-default-project.test.js` 6건, `test/desktop-workbench.test.js` 173건이 통과했다. 원본 DataGrip과 Rocketbrain 설치본에서 같은 Clone·Attach·매핑 입력은 Windows 잠금 해제 후 확인해야 한다. 이 소스 시험을 P0 화면 완료로 계산하지 않는다.
