# VCS Operations 소스 범위 (0.55 후보)

공식 [IntelliJ IDEA 2026.3](https://www.jetbrains.com/help/idea/2026.3/enabling-version-control.html)와 [DataGrip 2026.3](https://www.jetbrains.com/help/datagrip/2026.3/enabling-version-control.html) 문서는 두 제품 모두 Windows Alt+Backtick으로 VCS Operations 팝업을 열고 **Enable Version Control Integration**을 선택하도록 안내한다. 다음 단계는 버전 관리 시스템 선택과 Settings > Version Control > Directory Mappings다.

Rocketbrain은 Alt+Backtick을 Git 저장소가 아직 없는 열린 프로젝트에서도 Workbench의 VCS Operations 팝업으로 연결한다. 팝업에서 활성화 대화창과 Directory Mappings를 열고, 저장소가 열린 경우에만 Commit·Update·Push·Git 창 명령을 선택할 수 있다. 기존 VS Code Quick Pick의 VCS 목록은 제거했다. Java 모드는 기존 Git 전용 활성화·매핑 서비스를 사용한다. DataGrip 모드는 활성화 확인 후 선택한 열린 프로젝트 폴더에 Git 저장소가 없을 때만 `git init`을 실행하고, Git API로 동일 루트임을 확인한 뒤 매핑을 저장한다. Git 외 VCS는 현재 선택할 수 없다.

소스 검증은 Workbench·키맵·DataGrip 프로젝트 서비스·P0 감사 **180건 통과**, 확장 빌드 통과다. 소스 팝업의 위치는 원본 화면에서 아직 직접 관찰되지 않았고, 원본과 Rocketbrain 설치본의 같은 키 입력·창 배치·취소·결과·재시작 비교는 없다. DataGrip의 독립 [후보 계약](datagrip-vcs-mapping-candidate-054.json)에 있는 매핑 Edit/Remove/Ignore, 프로젝트 설정 파일 공유 질문, 미등록 루트 선제 알림과 다른 VCS는 남아 있다. 이 작업으로 선택 화면의 설치본 수락 관문은 **0/315** 그대로다.

DataGrip 첫 실행 뒤의 `default`는 현재 가상 작업공간이므로 열린 폴더 수가 0이다. 0.56 [후속 소스 후보](datagrip-default-vcs-056-source.md)는 이 상태의 Alt+Backtick 팝업에서 폴더 부재를 안내하고 New/Open Project로 연결하되, Enable을 비활성화한다. 실제 기본 프로젝트 생성과 원본 키 동작 대조는 남아 있다.
