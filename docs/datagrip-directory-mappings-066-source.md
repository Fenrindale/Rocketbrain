# DataGrip Directory Mappings 0.66 소스 범위

DataGrip의 [Directory Mappings](https://www.jetbrains.com/help/datagrip/settings-version-control-directory-mappings.html)는 디렉터리와 VCS의 목록, Add·Edit·Remove를 제공한다. [Version control integration](https://www.jetbrains.com/help/datagrip/enabling-version-control.html)은 미등록 Git 루트를 추가하거나 알림에서 Ignore할 수 있다고 설명한다. 원본 2026.3 설치본에서 각 버튼의 위치·팝업과 저장 결과는 아직 같은 조건으로 관찰하지 못했다.

Rocketbrain 0.66.0 소스 후보는 DataGrip Settings의 Directory Mappings에서 첨부된 디렉터리만 Add·Edit·Remove 대상으로 보여준다. 미등록 Git 루트는 저장소 메타데이터를 읽어 제안하지만, 명시적인 Add 전에는 Git 확장으로 열지 않는다. Ignore와 Unignore도 Settings의 초안에만 반영한다. **Apply/OK**는 매핑과 무시 목록을 프로젝트 범위의 한 기록으로 저장하고, **Cancel**은 초안을 버린다. 기존 명령으로 Git 매핑을 추가하는 경로는 유지한다.

적용 직전에는 목록의 revision, DataGrip 모드, 프로젝트 신뢰, 첨부 디렉터리를 다시 확인한다. 다른 매핑 변경이 진행 중이면 거부한다. 저장 뒤 상태가 바뀌면 이전 기록으로 복구한다. 기본 프로젝트에서 첨부를 분리하면 해당 매핑과 Ignore 결정도 지우며, 재첨부 때 자동 승인하지 않는다. 저장된 Git 선택은 Git API가 일시적으로 없어도 Settings에 남겨 보여주되, 활성 Git 연결로 표시하지 않는다.

`test/datagrip-projects-vscode.test.js` 28건과 DataGrip 관련/Workbench 집중 시험 합계 231건이 통과했다. 이는 소스 동작의 검사다. 원본 DataGrip과 Rocketbrain 설치본의 같은 버튼·팝업·입력·재시작 검증은 **0/315** 선택 화면 관문 안에서 아직 수행하지 않았다. GitHub Enterprise 가져오기 실패 원인도 이 변경으로 특정되지 않았다.
